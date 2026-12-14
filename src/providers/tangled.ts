import { gzipSync } from "node:zlib";
import { z } from "zod";
import { truncatePrBody } from "../changelog/formatReleasePr.js";
import { git } from "../git/git.js";
import { providerUrlSchema } from "./remote.js";
import type { Provider, ProviderDefinition, ProviderFetch, ProviderOptions } from "./types.js";

/** Tangled-specific provider options accepted in deltra.yaml. */
export interface TangledProviderOptions extends ProviderOptions {
  /** Optional ATProto PDS base URL override (defaults to DID/handle discovery). */
  pdsUrl?: string;
}

const DEFAULT_TANGLED_URL = "https://tangled.org";
const DEFAULT_PDS_URL = "https://bsky.social";
const PUBLIC_API_URL = "https://public.api.bsky.app";
const PLC_DIRECTORY_URL = "https://plc.directory";
const REQUEST_TIMEOUT_MS = 30000;

const PULL_COLLECTION = "sh.tangled.repo.pull";
const PULL_STATUS_COLLECTION = "sh.tangled.repo.pull.status";
const REPO_COLLECTION = "sh.tangled.repo";

const sessionSchema = z.object({
  accessJwt: z.string(),
  did: z.string(),
  handle: z.string().optional(),
});

const blobRefSchema = z.object({
  $type: z.literal("blob"),
  ref: z.object({ $link: z.string() }),
  mimeType: z.string(),
  size: z.number(),
});

const uploadBlobSchema = z.object({
  blob: blobRefSchema,
});

const createRecordSchema = z.object({
  uri: z.string(),
  cid: z.string().optional(),
});

const pullRoundSchema = z.object({
  createdAt: z.string(),
  patchBlob: blobRefSchema,
});

const pullRecordSchema = z.object({
  $type: z.literal(PULL_COLLECTION).optional(),
  title: z.string(),
  body: z.string().optional(),
  createdAt: z.string(),
  target: z.object({
    repo: z.string(),
    branch: z.string(),
  }),
  source: z
    .object({
      repo: z.string().optional(),
      branch: z.string(),
    })
    .optional(),
  rounds: z.array(pullRoundSchema).default([]),
});

const pullStatusRecordSchema = z.object({
  pull: z.string(),
  status: z.string().optional(),
});

const repoRecordSchema = z.object({
  name: z.string().optional(),
  repoDid: z.string().optional(),
});

const listRecordsSchema = z.object({
  records: z.array(
    z.object({
      uri: z.string(),
      cid: z.string().optional(),
      value: z.unknown(),
    }),
  ),
  cursor: z.string().optional(),
});

const didDocumentSchema = z.object({
  service: z
    .array(
      z.object({
        id: z.string(),
        type: z.string().optional(),
        serviceEndpoint: z.string(),
      }),
    )
    .optional(),
});

const resolveHandleSchema = z.object({
  did: z.string(),
});

/** Parsed owner (handle or DID) and repository name for a Tangled remote. */
export interface TangledRepoRef {
  owner: string;
  repo: string;
}

/**
 * Parse a Tangled owner/repository pair from an explicit repository string or a Git remote URL.
 * Supports `owner/repo`, `@owner/repo`, `did:plc:.../repo`, SSH SCP-like URLs, `ssh://`, and `https://`.
 */
export function parseTangledRepo(input: string): TangledRepoRef | null {
  const trimmed = input
    .trim()
    .replace(/\/+$/, "")
    .replace(/\.git$/, "");
  if (!trimmed) return null;

  let path = trimmed;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      path = new URL(trimmed).pathname.replace(/^\/+/, "");
    } catch {
      return null;
    }
  } else if (/^[^/]+@[^/:]+:/.test(trimmed)) {
    // SCP-like SSH syntax: git@tangled.org:owner/repo or git@tangled.org:did:plc:xxx/repo
    const colon = trimmed.indexOf(":");
    path = trimmed.slice(colon + 1).replace(/^\/+/, "");
  }

  const slash = path.lastIndexOf("/");
  if (slash <= 0 || slash === path.length - 1) return null;

  const rawOwner = path.slice(0, slash);
  const repo = path.slice(slash + 1);
  // Reject extra path segments unless the owner is a DID (which never contains `/`).
  if (rawOwner.includes("/")) return null;

  const owner = rawOwner.replace(/^@/, "");
  if (!owner || !/^[\w.-]+$/.test(repo)) return null;
  if (!/^did:[a-z0-9]+:[A-Za-z0-9._:%-]+$/.test(owner) && !/^[\w.-]+$/.test(owner)) return null;

  return { owner, repo };
}

/** Extract the record key (rkey) from an AT-URI (`at://did/collection/rkey`). */
function rkeyFromUri(uri: string): string {
  const parts = uri.split("/");
  const rkey = parts[parts.length - 1];
  if (!rkey) throw new Error("Invalid AT-URI: " + uri);
  return rkey;
}

/**
 * Build a `git format-patch` diff between `base` and `branch` and return it gzipped.
 * Uses the pushed remote branch when no local branch ref exists (as created by `releaseBranch`).
 */
function buildGzippedPatch(root: string, remote: string, base: string, branch: string): Uint8Array {
  let baseRef: string;
  try {
    baseRef = git(root, "rev-parse", "--verify", `refs/remotes/${remote}/${base}`).trim();
  } catch {
    baseRef = git(root, "rev-parse", "--verify", "HEAD").trim();
  }

  let branchRef: string;
  const remoteRef = git(root, "ls-remote", "--heads", remote, `refs/heads/${branch}`)
    .trim()
    .split("\t")[0];
  if (remoteRef) {
    git(root, "fetch", "--no-tags", "--no-write-fetch-head", remote, `refs/heads/${branch}`);
    branchRef = remoteRef;
  } else {
    branchRef = git(root, "rev-parse", "--verify", `refs/heads/${branch}`).trim();
  }

  const patch = git(root, "format-patch", "--stdout", `${baseRef}..${branchRef}`);
  return gzipSync(Buffer.from(patch, "utf8"));
}

/**
 * Create a Tangled (AT Protocol) provider for `deltra release-pr` and `deltra publish`.
 *
 * Authenticates via ATProto handle/DID + App Password (`TANGLED_HANDLE` and `TANGLED_APP_PASSWORD`)
 * using `com.atproto.server.createSession`. Pull requests are stored as `sh.tangled.repo.pull`
 * records on the authenticated user's PDS. `release()` is a no-op, relying on pushed Git tags.
 */
export function tangled(
  root: string,
  send: ProviderFetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
  options: TangledProviderOptions = {},
): Provider {
  const handle = env.TANGLED_HANDLE?.trim();
  const appPassword = env.TANGLED_APP_PASSWORD;
  if (!handle || !appPassword) {
    throw new Error("Set TANGLED_HANDLE and TANGLED_APP_PASSWORD.");
  }

  const remote = env.TANGLED_REMOTE || options.remote || "origin";
  const repoInput = env.TANGLED_REPOSITORY ?? git(root, "remote", "get-url", remote).trim();
  const parsedRepo = parseTangledRepo(repoInput);
  if (!parsedRepo) {
    throw new Error("Set TANGLED_REPOSITORY to owner/repository.");
  }
  const { owner, repo } = parsedRepo;

  const tangledUrl = (env.TANGLED_URL || options.url || DEFAULT_TANGLED_URL).replace(/\/$/, "");
  const configuredPdsUrl = (env.TANGLED_PDS_URL || options.pdsUrl || "").replace(/\/$/, "");

  async function requestJson(url: string, init: RequestInit, label: string): Promise<unknown> {
    const response = await send(url, {
      ...init,
      headers: {
        "User-Agent": "deltra",
        ...init.headers,
      },
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Tangled ${label} failed (HTTP ${response.status}).`);
    }
    return response.json();
  }

  async function resolveHandleToDid(identifier: string): Promise<string> {
    if (identifier.startsWith("did:")) return identifier;
    const base = configuredPdsUrl || PUBLIC_API_URL;
    const query = new URLSearchParams({ handle: identifier });
    const data = await requestJson(
      `${base}/xrpc/com.atproto.identity.resolveHandle?${query}`,
      { method: "GET" },
      "resolveHandle",
    );
    return resolveHandleSchema.parse(data).did;
  }

  async function resolvePdsForDid(did: string): Promise<string> {
    let docUrl: string;
    if (did.startsWith("did:plc:")) {
      docUrl = `${PLC_DIRECTORY_URL}/${encodeURIComponent(did)}`;
    } else if (did.startsWith("did:web:")) {
      const host = decodeURIComponent(did.slice("did:web:".length));
      docUrl = `https://${host}/.well-known/did.json`;
    } else {
      return DEFAULT_PDS_URL;
    }

    try {
      const doc = didDocumentSchema.parse(
        await requestJson(docUrl, { method: "GET" }, "DID lookup"),
      );
      const endpoint = doc.service?.find(
        (svc) => svc.id === "#atproto_pds" || svc.type === "AtprotoPersonalDataServer",
      )?.serviceEndpoint;
      return endpoint ? endpoint.replace(/\/$/, "") : DEFAULT_PDS_URL;
    } catch {
      return DEFAULT_PDS_URL;
    }
  }

  async function listAllRecords(pdsUrl: string, repoDid: string, collection: string) {
    const all: Array<{ uri: string; cid?: string; value: unknown }> = [];
    let cursor: string | undefined;
    do {
      const query = new URLSearchParams({ repo: repoDid, collection, limit: "100" });
      if (cursor) query.set("cursor", cursor);
      const page = listRecordsSchema.parse(
        await requestJson(
          `${pdsUrl}/xrpc/com.atproto.repo.listRecords?${query}`,
          { method: "GET" },
          `listRecords ${collection}`,
        ),
      );
      all.push(...page.records);
      cursor = page.cursor;
    } while (cursor);
    return all;
  }

  let cachedSession:
    | { accessJwt: string; did: string; handle?: string; pdsUrl: string }
    | undefined;
  async function getSession() {
    if (cachedSession) return cachedSession;
    const pdsUrl = configuredPdsUrl || (await resolvePdsForDid(await resolveHandleToDid(handle!)));
    const data = await requestJson(
      `${pdsUrl}/xrpc/com.atproto.server.createSession`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: handle, password: appPassword }),
      },
      "createSession",
    );
    const session = sessionSchema.parse(data);
    cachedSession = { ...session, pdsUrl };
    return cachedSession;
  }

  let cachedTargetRepo: string | undefined;
  async function resolveTargetRepo(session: { did: string; handle?: string; pdsUrl: string }) {
    if (cachedTargetRepo) return cachedTargetRepo;
    const isSelf = owner === session.did || owner === session.handle || owner === handle;
    const ownerDid = isSelf ? session.did : await resolveHandleToDid(owner);
    const ownerPds = isSelf
      ? session.pdsUrl
      : configuredPdsUrl || (await resolvePdsForDid(ownerDid));
    const records = await listAllRecords(ownerPds, ownerDid, REPO_COLLECTION);
    const match = records.find((entry) => {
      const parsed = repoRecordSchema.safeParse(entry.value);
      if (!parsed.success) return false;
      return parsed.data.name === repo || rkeyFromUri(entry.uri) === repo;
    });
    if (!match) {
      throw new Error(`Tangled repository ${owner}/${repo} not found on PDS.`);
    }
    const parsed = repoRecordSchema.parse(match.value);
    cachedTargetRepo = parsed.repoDid ?? match.uri;
    return cachedTargetRepo;
  }

  function pullUrl(rkey: string): string {
    return `${tangledUrl}/${owner}/${repo}/pulls/${rkey}`;
  }

  return {
    async pull(base, branch, body, title = "Version packages") {
      const safeBody = truncatePrBody(body);
      const session = await getSession();
      const targetRepo = await resolveTargetRepo(session);

      const [pullRecords, statusRecords] = await Promise.all([
        listAllRecords(session.pdsUrl, session.did, PULL_COLLECTION),
        listAllRecords(session.pdsUrl, session.did, PULL_STATUS_COLLECTION),
      ]);

      // Track the latest status per pull URI (sorted by TID rkey so newer status wins).
      const latestStatus = new Map<string, { rkey: string; status: string }>();
      for (const entry of statusRecords) {
        const parsed = pullStatusRecordSchema.safeParse(entry.value);
        if (!parsed.success) continue;
        const statusRkey = rkeyFromUri(entry.uri);
        const current = latestStatus.get(parsed.data.pull);
        if (!current || statusRkey > current.rkey) {
          latestStatus.set(parsed.data.pull, {
            rkey: statusRkey,
            status: parsed.data.status ?? "sh.tangled.repo.pull.status.open",
          });
        }
      }

      const existing = pullRecords
        .map((entry) => {
          const parsed = pullRecordSchema.safeParse(entry.value);
          return parsed.success
            ? { uri: entry.uri, rkey: rkeyFromUri(entry.uri), value: parsed.data }
            : null;
        })
        .find((entry) => {
          if (!entry) return false;
          const state = latestStatus.get(entry.uri)?.status;
          if (state && state !== "sh.tangled.repo.pull.status.open") return false;
          return (
            entry.value.target.repo === targetRepo &&
            entry.value.target.branch === base &&
            entry.value.source?.branch === branch
          );
        });

      if (existing && existing.value.title === title && (existing.value.body ?? "") === safeBody) {
        return pullUrl(existing.rkey);
      }

      const gzippedPatch = buildGzippedPatch(root, remote, base, branch);
      const uploaded = uploadBlobSchema.parse(
        await requestJson(
          `${session.pdsUrl}/xrpc/com.atproto.repo.uploadBlob`,
          {
            method: "POST",
            headers: {
              Authorization: "Bearer " + session.accessJwt,
              "Content-Type": "application/gzip",
            },
            body: gzippedPatch,
          },
          "uploadBlob",
        ),
      );

      const now = new Date().toISOString();
      const round = { createdAt: now, patchBlob: uploaded.blob };

      if (existing) {
        await requestJson(
          `${session.pdsUrl}/xrpc/com.atproto.repo.putRecord`,
          {
            method: "POST",
            headers: {
              Authorization: "Bearer " + session.accessJwt,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              repo: session.did,
              collection: PULL_COLLECTION,
              rkey: existing.rkey,
              record: {
                ...existing.value,
                $type: PULL_COLLECTION,
                title,
                body: safeBody,
                rounds: [...existing.value.rounds, round],
              },
            }),
          },
          "putRecord",
        );
        return pullUrl(existing.rkey);
      }

      const created = createRecordSchema.parse(
        await requestJson(
          `${session.pdsUrl}/xrpc/com.atproto.repo.createRecord`,
          {
            method: "POST",
            headers: {
              Authorization: "Bearer " + session.accessJwt,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              repo: session.did,
              collection: PULL_COLLECTION,
              record: {
                $type: PULL_COLLECTION,
                title,
                body: safeBody,
                createdAt: now,
                target: { repo: targetRepo, branch: base },
                source: { repo: targetRepo, branch },
                rounds: [round],
              },
            }),
          },
          "createRecord",
        ),
      );
      return pullUrl(rkeyFromUri(created.uri));
    },

    async release() {
      // Tangled has no separate release/release-notes API; rely on pushed Git tags.
    },
  };
}

/** Provider registration metadata for Tangled. */
export const tangledProvider: ProviderDefinition<"tangled", TangledProviderOptions> = {
  name: "tangled",
  envSecrets: ["TANGLED_APP_PASSWORD"],
  configFields: {
    pdsUrl: providerUrlSchema.optional(),
  },
  create: ({ root, options, send, env }) => tangled(root, send, env, options),
};
