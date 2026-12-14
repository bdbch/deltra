import { test, expect } from "bun:test";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { readConfig } from "../src/config/readConfig.js";
import { packageManagerEnv } from "../src/ecosystems/javascript/packageManagerEnv.js";
import { git } from "../src/git/git.js";
import {
  getProviderSecretEnvVars,
  isProviderSecretEnvVar,
  resolveProviderConfig,
} from "../src/providers/index.js";
import { parseTangledRepo, tangled } from "../src/providers/tangled.js";
import { project } from "./project.js";
import { cli } from "./cli.js";

function initTangledGitRepo(files: Record<string, unknown> = {}) {
  const { root, write } = project({
    "package.json": { name: "tangled-demo", version: "1.0.0" },
    ...files,
  });
  const remote = project().root + "/remote.git";
  git(root, "init", "--bare", remote);
  git(root, "init", "-b", "main");
  git(root, "config", "user.name", "Test");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "commit.gpgsign", "false");
  git(root, "remote", "add", "origin", remote);
  git(root, "add", ".");
  git(root, "commit", "-qm", "Init");
  git(root, "push", "origin", "main");
  return { root, remote, write };
}

test("parseTangledRepo handles SSH, HTTPS, handle, DID and rejects malformed inputs", () => {
  expect(parseTangledRepo("git@tangled.org:bdbch.de/deltra.git")).toEqual({
    owner: "bdbch.de",
    repo: "deltra",
  });
  expect(parseTangledRepo("git@tangled.sh:did:plc:abc123/deltra")).toEqual({
    owner: "did:plc:abc123",
    repo: "deltra",
  });
  expect(parseTangledRepo("ssh://git@tangled.org/bdbch.de/deltra.git")).toEqual({
    owner: "bdbch.de",
    repo: "deltra",
  });
  expect(parseTangledRepo("https://tangled.org/@bdbch.de/deltra")).toEqual({
    owner: "bdbch.de",
    repo: "deltra",
  });
  expect(parseTangledRepo("https://tangled.org/did:plc:abc123/deltra.git")).toEqual({
    owner: "did:plc:abc123",
    repo: "deltra",
  });
  expect(parseTangledRepo("bdbch.de/deltra")).toEqual({
    owner: "bdbch.de",
    repo: "deltra",
  });

  expect(parseTangledRepo("")).toBeNull();
  expect(parseTangledRepo("deltra")).toBeNull();
  expect(parseTangledRepo("https://tangled.org/a/b/c")).toBeNull();
  expect(parseTangledRepo("/only-repo")).toBeNull();
});

test("deltra.yaml provider config defaults to github, supports shorthand/object and CLI override", () => {
  const { root } = project();
  expect(readConfig(root, "").provider).toEqual({ type: "github" });
  expect(readConfig(root, "provider: tangled\n").provider).toEqual({ type: "tangled" });
  expect(
    readConfig(
      root,
      "provider:\n  type: tangled\n  url: https://tangled.org\n  pdsUrl: https://pds.example\n  remote: tangled\n",
    ).provider,
  ).toEqual({
    type: "tangled",
    url: "https://tangled.org",
    pdsUrl: "https://pds.example",
    remote: "tangled",
  });
  expect(() => readConfig(root, "provider: unknown\n")).toThrow("deltra.yaml");
  expect(() =>
    readConfig(root, "provider:\n  type: tangled\n  pdsUrl: https://user:pass@pds.example\n"),
  ).toThrow("embedded credentials");

  expect(getProviderSecretEnvVars()).toContain("TANGLED_APP_PASSWORD");
  expect(isProviderSecretEnvVar("tangled_app_password")).toBe(true);
  expect(
    packageManagerEnv({
      TANGLED_APP_PASSWORD: "secret",
      NODE_AUTH_TOKEN: "npm",
    }),
  ).toEqual({ NODE_AUTH_TOKEN: "npm" });

  expect(resolveProviderConfig({ type: "github" })).toEqual({ type: "github" });
  expect(resolveProviderConfig({ type: "github" }, "tangled")).toEqual({ type: "tangled" });
  expect(
    resolveProviderConfig({ type: "tangled", pdsUrl: "https://pds.example" }, "tangled"),
  ).toEqual({ type: "tangled", pdsUrl: "https://pds.example" });
  expect(() => resolveProviderConfig({ type: "github" }, "bogus")).toThrow(
    'Unknown provider "bogus"',
  );
});

test("tangled validates required credentials and repository", () => {
  const { root } = project();
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "git@tangled.org:alice.bsky.social/demo.git");

  expect(() => tangled(root, fetch, {})).toThrow("TANGLED_HANDLE and TANGLED_APP_PASSWORD");
  expect(() => tangled(root, fetch, { TANGLED_HANDLE: "alice.bsky.social" })).toThrow(
    "TANGLED_HANDLE and TANGLED_APP_PASSWORD",
  );
  expect(() =>
    tangled(root, fetch, {
      TANGLED_HANDLE: "alice.bsky.social",
      TANGLED_APP_PASSWORD: "secret",
      TANGLED_REPOSITORY: "not-a-repo",
    }),
  ).toThrow("TANGLED_REPOSITORY");
});

test("tangled creates, skips unchanged, updates with new round, ignores closed PRs and no-ops release()", async () => {
  const { root, write } = initTangledGitRepo();
  // Create a release commit on a branch and push it to origin.
  git(root, "checkout", "-qb", "deltra/release");
  write("package.json", { name: "tangled-demo", version: "1.1.0" });
  git(root, "add", "package.json");
  git(root, "commit", "-qm", "Version packages");
  git(root, "push", "-q", "origin", "deltra/release");
  git(root, "checkout", "-q", "main");

  const did = "did:plc:alice123";
  const repoDid = "did:plc:repo999";
  const calls: string[] = [];
  const uploadedPatches: string[] = [];
  const pulls: Array<{ uri: string; value: Record<string, unknown> }> = [];
  const statuses: Array<{ uri: string; value: Record<string, unknown> }> = [];
  let rkeyCounter = 1;
  let blobCounter = 1;

  const provider = tangled(
    root,
    async (url, init) => {
      const parsedUrl = new URL(url);
      calls.push(`${init.method ?? "GET"} ${parsedUrl.pathname}`);

      if (parsedUrl.pathname === "/xrpc/com.atproto.server.createSession") {
        const body = JSON.parse(String(init.body));
        expect(body).toEqual({ identifier: "alice.bsky.social", password: "app-password" });
        return Response.json({ accessJwt: "jwt-123", did, handle: "alice.bsky.social" });
      }

      if (parsedUrl.pathname === "/xrpc/com.atproto.repo.listRecords") {
        const collection = parsedUrl.searchParams.get("collection");
        if (collection === "sh.tangled.repo") {
          return Response.json({
            records: [
              {
                uri: `at://${did}/sh.tangled.repo/3krepo1`,
                value: { $type: "sh.tangled.repo", name: "demo", repoDid },
              },
            ],
          });
        }
        if (collection === "sh.tangled.repo.pull") {
          return Response.json({ records: pulls });
        }
        if (collection === "sh.tangled.repo.pull.status") {
          return Response.json({ records: statuses });
        }
      }

      if (parsedUrl.pathname === "/xrpc/com.atproto.repo.uploadBlob") {
        expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/gzip");
        expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer jwt-123");
        const bytes = init.body as Uint8Array;
        const patchText = gunzipSync(Buffer.from(bytes)).toString("utf8");
        uploadedPatches.push(patchText);
        return Response.json({
          blob: {
            $type: "blob",
            ref: { $link: `bafkreitest${blobCounter++}` },
            mimeType: "application/gzip",
            size: bytes.byteLength,
          },
        });
      }

      if (parsedUrl.pathname === "/xrpc/com.atproto.repo.createRecord") {
        const body = JSON.parse(String(init.body));
        const rkey = `3kpull${rkeyCounter++}`;
        const uri = `at://${did}/sh.tangled.repo.pull/${rkey}`;
        pulls.push({ uri, value: body.record });
        return Response.json({ uri, cid: "cid-new" });
      }

      if (parsedUrl.pathname === "/xrpc/com.atproto.repo.putRecord") {
        const body = JSON.parse(String(init.body));
        const uri = `at://${did}/sh.tangled.repo.pull/${body.rkey}`;
        const idx = pulls.findIndex((p) => p.uri === uri);
        pulls[idx] = { uri, value: body.record };
        return Response.json({ uri, cid: "cid-updated" });
      }

      throw new Error("Unexpected request: " + url);
    },
    {
      TANGLED_HANDLE: "alice.bsky.social",
      TANGLED_APP_PASSWORD: "app-password",
      TANGLED_PDS_URL: "https://pds.example",
      TANGLED_REPOSITORY: "alice.bsky.social/demo",
    },
  );

  // 1. Creates a new PR.
  const firstUrl = await provider.pull("main", "deltra/release", "v1 notes", "Version packages");
  expect(firstUrl).toBe("https://tangled.org/alice.bsky.social/demo/pulls/3kpull1");
  expect(uploadedPatches).toHaveLength(1);
  expect(uploadedPatches[0]).toContain("Subject: [PATCH] Version packages");
  expect(pulls).toHaveLength(1);
  expect((pulls[0]!.value.rounds as unknown[]).length).toBe(1);

  // 2. Identical call is idempotent (no uploadBlob or putRecord).
  const writesBefore = calls.filter(
    (c) => c.includes("uploadBlob") || c.includes("createRecord") || c.includes("putRecord"),
  ).length;
  const secondUrl = await provider.pull("main", "deltra/release", "v1 notes", "Version packages");
  expect(secondUrl).toBe(firstUrl);
  const writesAfter = calls.filter(
    (c) => c.includes("uploadBlob") || c.includes("createRecord") || c.includes("putRecord"),
  ).length;
  expect(writesAfter).toBe(writesBefore);

  // 3. Updated body appends a second round via putRecord.
  const updatedUrl = await provider.pull("main", "deltra/release", "v2 notes", "Version packages");
  expect(updatedUrl).toBe(firstUrl);
  expect(pulls).toHaveLength(1);
  expect(pulls[0]!.value.body).toBe("v2 notes");
  expect((pulls[0]!.value.rounds as unknown[]).length).toBe(2);

  // 4. Mark PR as merged -> next pull creates a brand-new PR record.
  statuses.push({
    uri: `at://${did}/sh.tangled.repo.pull.status/3kstatus1`,
    value: {
      pull: `at://${did}/sh.tangled.repo.pull/3kpull1`,
      status: "sh.tangled.repo.pull.status.merged",
    },
  });
  const freshUrl = await provider.pull("main", "deltra/release", "v2 notes", "Version packages");
  expect(freshUrl).toBe("https://tangled.org/alice.bsky.social/demo/pulls/3kpull2");
  expect(pulls).toHaveLength(2);

  // 5. release() is a no-op and makes zero network requests.
  const callCountBeforeRelease = calls.length;
  await provider.release("v1.1.0", "notes", false, "deadbeef", "true");
  expect(calls.length).toBe(callCountBeforeRelease);
});

test("tangled resolves PDS from handle and PLC directory when TANGLED_PDS_URL is omitted", async () => {
  const { root, write } = initTangledGitRepo();
  git(root, "checkout", "-qb", "deltra/release");
  write("package.json", { name: "tangled-demo", version: "1.0.1" });
  git(root, "add", "package.json");
  git(root, "commit", "-qm", "Version packages");
  git(root, "push", "-q", "origin", "deltra/release");
  git(root, "checkout", "-q", "main");

  const did = "did:plc:bob456";
  const seenHosts: string[] = [];

  const provider = tangled(
    root,
    async (url, init) => {
      const parsed = new URL(url);
      seenHosts.push(parsed.host);

      if (parsed.pathname === "/xrpc/com.atproto.identity.resolveHandle") {
        return Response.json({ did });
      }
      if (parsed.host === "plc.directory") {
        return Response.json({
          service: [
            {
              id: "#atproto_pds",
              type: "AtprotoPersonalDataServer",
              serviceEndpoint: "https://custom-pds.example",
            },
          ],
        });
      }
      if (parsed.host === "custom-pds.example") {
        if (parsed.pathname === "/xrpc/com.atproto.server.createSession") {
          return Response.json({ accessJwt: "jwt-bob", did, handle: "bob.example" });
        }
        if (parsed.pathname === "/xrpc/com.atproto.repo.listRecords") {
          const collection = parsed.searchParams.get("collection");
          if (collection === "sh.tangled.repo") {
            return Response.json({
              records: [
                {
                  uri: `at://${did}/sh.tangled.repo/3krepo`,
                  value: { name: "demo" },
                },
              ],
            });
          }
          return Response.json({ records: [] });
        }
        if (parsed.pathname === "/xrpc/com.atproto.repo.uploadBlob") {
          const bytes = init.body as Uint8Array;
          return Response.json({
            blob: {
              $type: "blob",
              ref: { $link: "bafkreibob" },
              mimeType: "application/gzip",
              size: bytes.byteLength,
            },
          });
        }
        if (parsed.pathname === "/xrpc/com.atproto.repo.createRecord") {
          return Response.json({ uri: `at://${did}/sh.tangled.repo.pull/3kbob1` });
        }
      }
      throw new Error("Unexpected URL: " + url);
    },
    {
      TANGLED_HANDLE: "bob.example",
      TANGLED_APP_PASSWORD: "bob-password",
      TANGLED_REPOSITORY: "bob.example/demo",
    },
  );

  const url = await provider.pull("main", "deltra/release", "notes");
  expect(url).toBe("https://tangled.org/bob.example/demo/pulls/3kbob1");
  expect(seenHosts).toContain("public.api.bsky.app");
  expect(seenHosts).toContain("plc.directory");
  expect(seenHosts).toContain("custom-pds.example");
});

test("CLI release-pr and publish work end-to-end with Tangled provider config and flags", async () => {
  const did = "did:plc:cliuser";
  const createdRecords: Array<Record<string, unknown>> = [];

  const server = createServer(async (req, res) => {
    const parsed = new URL(req.url!, "http://127.0.0.1");
    res.setHeader("Content-Type", "application/json");

    if (parsed.pathname === "/xrpc/com.atproto.server.createSession") {
      res.writeHead(200);
      res.end(JSON.stringify({ accessJwt: "cli-jwt", did, handle: "cli.example" }));
      return;
    }
    if (parsed.pathname === "/xrpc/com.atproto.repo.listRecords") {
      const collection = parsed.searchParams.get("collection");
      res.writeHead(200);
      if (collection === "sh.tangled.repo") {
        res.end(
          JSON.stringify({
            records: [
              {
                uri: `at://${did}/sh.tangled.repo/3kcli`,
                value: { name: "tangled-demo", repoDid: "did:plc:clirepo" },
              },
            ],
          }),
        );
        return;
      }
      res.end(JSON.stringify({ records: [] }));
      return;
    }
    if (parsed.pathname === "/xrpc/com.atproto.repo.uploadBlob") {
      let size = 0;
      for await (const chunk of req) size += (chunk as Buffer).length;
      res.writeHead(200);
      res.end(
        JSON.stringify({
          blob: {
            $type: "blob",
            ref: { $link: "bafkreicli" },
            mimeType: "application/gzip",
            size,
          },
        }),
      );
      return;
    }
    if (parsed.pathname === "/xrpc/com.atproto.repo.createRecord") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      createdRecords.push(JSON.parse(raw));
      res.writeHead(200);
      res.end(JSON.stringify({ uri: `at://${did}/sh.tangled.repo.pull/3kclipr` }));
      return;
    }
    res.writeHead(404);
    res.end(JSON.stringify({ error: "not found" }));
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const pdsUrl = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
    const { root } = initTangledGitRepo({
      "deltra.yaml": `provider:\n  type: tangled\n  pdsUrl: ${pdsUrl}\n`,
      ".deltra/feat.md": "---\ntangled-demo: minor\n---\nAdd Tangled support.\n",
    });

    const proc = Bun.spawn(
      [
        process.execPath,
        "run",
        "--bun",
        fileURLToPath(new URL("../src/cli/index.ts", import.meta.url)),
        "release-pr",
        "--json",
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          TANGLED_HANDLE: "cli.example",
          TANGLED_APP_PASSWORD: "cli-password",
          TANGLED_REPOSITORY: "cli.example/tangled-demo",
          CI: "true",
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const out = JSON.parse(await new Response(proc.stdout).text());
    const code = await proc.exited;
    expect(code, JSON.stringify(out)).toBe(0);
    expect(out.url).toBe("https://tangled.org/cli.example/tangled-demo/pulls/3kclipr");
    expect(createdRecords).toHaveLength(1);

    // Reject conflicting --github and --provider tangled on publish.
    const conflict = cli(
      root,
      "publish",
      "--github",
      "--provider",
      "tangled",
      "--dry-run",
      "--json",
    );
    expect(conflict.status).toBe(1);
    expect(JSON.parse(conflict.stdout).error).toContain("Cannot combine --github with --provider");
  } finally {
    server.close();
  }
});
