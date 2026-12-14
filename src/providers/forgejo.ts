import { z } from "zod";
import { truncatePrBody } from "../changelog/formatReleasePr.js";
import { git } from "../git/git.js";
import { extractRemoteHost } from "./remote.js";
import type { Provider, ProviderDefinition, ProviderFetch, ProviderOptions } from "./types.js";

/** Forgejo/Gitea-compatible provider flavors. */
export type ForgejoFlavor = "codeberg" | "forgejo" | "gitea";

/** Optional configuration for the Codeberg, Forgejo, and Gitea provider. */
export interface ForgejoOptions extends ProviderOptions {
  type?: ForgejoFlavor;
}

const DEFAULT_API_BASE = "https://codeberg.org/api/v1";
const PAGE_SIZE = 50;

const pullListSchema = z.array(
  z.object({
    number: z.number(),
    title: z.string().optional(),
    body: z.string().nullable(),
    html_url: z.string(),
    head: z.object({
      ref: z.string(),
      repo: z
        .object({
          full_name: z.string().optional(),
        })
        .nullable()
        .optional(),
    }),
    base: z.object({
      ref: z.string(),
    }),
  }),
);

function formatProviderName(type: ForgejoFlavor): string {
  if (type === "codeberg") return "Codeberg";
  if (type === "gitea") return "Gitea";
  return "Forgejo";
}

function normalizeApiBase(raw: string): string {
  const trimmed = raw.replace(/\/+$/, "");
  return trimmed.endsWith("/api/v1") ? trimmed : trimmed + "/api/v1";
}

function readRemoteUrl(root: string, remote: string): string {
  try {
    return git(root, "remote", "get-url", remote).trim();
  } catch {
    return "";
  }
}

function resolveApiBase(remoteUrl: string, explicit?: string): string {
  if (explicit) return normalizeApiBase(explicit);

  const remote = extractRemoteHost(remoteUrl);
  if (remote) return `${remote.protocol}//${remote.host}/api/v1`;

  return DEFAULT_API_BASE;
}

/** Create a Codeberg, Forgejo, or Gitea v1 REST API provider adapter. */
export function forgejo(
  root: string,
  send: ProviderFetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
  options: ForgejoOptions = {},
): Provider {
  const type = options.type ?? "forgejo";
  const prefix = type.toUpperCase();
  const token = env[`${prefix}_TOKEN`];
  if (!token) throw new Error(`Set ${prefix}_TOKEN.`);

  const remote = options.remote || "origin";
  const remoteUrl = readRemoteUrl(root, remote);
  const repo =
    env[`${prefix}_REPOSITORY`] ||
    remoteUrl.replace(/\.git$/, "").match(/[:/]([\w.-]+\/[\w.-]+)$/)?.[1];
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new Error(`Set ${prefix}_REPOSITORY to owner/repository.`);
  }

  const label = formatProviderName(type);
  const baseUrl = resolveApiBase(remoteUrl, env[`${prefix}_API_URL`] || options.url);
  const api = baseUrl + "/repos/" + repo;

  async function request(path: string, method = "GET", body?: unknown) {
    const response = await send(api + path, {
      method,
      headers: {
        Authorization: "token " + token,
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "deltra",
      },
      redirect: "error",
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
    });
    if (response.status === 404 && path.startsWith("/releases/tags/")) return null;
    if (!response.ok) {
      throw new Error(
        label +
          " " +
          method +
          " " +
          path +
          " failed (HTTP " +
          response.status +
          "). Check repository permissions.",
      );
    }
    return response.json();
  }

  async function findOpenPull(base: string, branch: string) {
    const normalizedRepo = repo!.toLowerCase();
    for (let page = 1; ; page++) {
      const query = new URLSearchParams({
        state: "open",
        limit: String(PAGE_SIZE),
        page: String(page),
      });
      const pulls = pullListSchema.parse(await request("/pulls?" + query));
      // Self-hosted instances can cap the page size below the requested limit.
      if (pulls.length === 0) return undefined;
      const match = pulls.find(
        (pr) =>
          pr.base.ref === base &&
          pr.head.ref === branch &&
          pr.head.repo !== null &&
          (!pr.head.repo?.full_name || pr.head.repo.full_name.toLowerCase() === normalizedRepo),
      );
      if (match) return match;
    }
  }

  return {
    async pull(base, branch, body, title = "Version packages") {
      const safeBody = truncatePrBody(body);
      const existing = await findOpenPull(base, branch);
      if (
        existing?.body === safeBody &&
        (existing.title === undefined || existing.title === title)
      ) {
        return existing.html_url;
      }
      const result = existing
        ? await request("/pulls/" + existing.number, "PATCH", { title, body: safeBody })
        : await request("/pulls", "POST", {
            base,
            head: branch,
            title,
            body: safeBody,
          });
      return z.object({ html_url: z.string() }).parse(result).html_url;
    },

    async release(tag, body, prerelease, sha) {
      if (await request("/releases/tags/" + encodeURIComponent(tag))) return;
      await request("/releases", "POST", {
        tag_name: tag,
        target_commitish: sha,
        name: tag,
        body,
        draft: false,
        prerelease,
      });
    },
  };
}

function createForgejoDefinition<TName extends ForgejoFlavor>(
  name: TName,
  envSecrets: readonly string[],
): ProviderDefinition<TName, ProviderOptions> {
  return {
    name,
    envSecrets,
    create: ({ root, options, send, env }) => forgejo(root, send, env, { ...options, type: name }),
  };
}

/** Provider registration metadata for Codeberg. */
export const codebergProvider = createForgejoDefinition("codeberg", ["CODEBERG_TOKEN"]);

/** Provider registration metadata for Forgejo. */
export const forgejoProvider = createForgejoDefinition("forgejo", ["FORGEJO_TOKEN"]);

/** Provider registration metadata for Gitea. */
export const giteaProvider = createForgejoDefinition("gitea", ["GITEA_TOKEN"]);
