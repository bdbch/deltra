import { test, expect } from "bun:test";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { ProviderFetch } from "../src/providers/types.js";
import { fileURLToPath } from "node:url";
import { readConfig } from "../src/config/readConfig.js";
import { packageManagerEnv } from "../src/ecosystems/javascript/packageManagerEnv.js";
import { git } from "../src/git/git.js";
import {
  getProviderSecretEnvVars,
  isProviderSecretEnvVar,
  resolveProviderConfig,
} from "../src/providers/index.js";
import { parseTangledRepo } from "../src/providers/tangled/parseTangledRepo.js";
import { tangled } from "../src/providers/tangled.js";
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
  const groups = "groups:\n  default:\n    packages: [example]\n";
  expect(readConfig(root, groups).provider).toEqual({ type: "github" });
  expect(readConfig(root, "provider: tangled\n" + groups).provider).toEqual({ type: "tangled" });
  expect(
    readConfig(
      root,
      "provider:\n  type: tangled\n  url: https://tangled.org\n  pdsUrl: https://pds.example\n  remote: tangled\n" +
        groups,
    ).provider,
  ).toEqual({
    type: "tangled",
    url: "https://tangled.org",
    pdsUrl: "https://pds.example",
    remote: "tangled",
  });
  expect(() => readConfig(root, "provider: unknown\n" + groups)).toThrow("deltra.yaml");
  expect(() =>
    readConfig(
      root,
      "provider:\n  type: tangled\n  pdsUrl: https://user:pass@pds.example\n" + groups,
    ),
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

test("only Tangled pull requests require credentials and a repository", async () => {
  const { root } = project();
  const provider = tangled(root, fetch, {});
  await provider.release("v1", "", false, "deadbeef");
  await expect(provider.pull("main", "release", "notes")).rejects.toThrow(
    "TANGLED_HANDLE and TANGLED_APP_PASSWORD",
  );
  const invalid = tangled(root, fetch, {
    TANGLED_HANDLE: "bot.example",
    TANGLED_APP_PASSWORD: "secret",
    TANGLED_REPOSITORY: "invalid",
  });
  await expect(invalid.pull("main", "release", "notes")).rejects.toThrow("TANGLED_REPOSITORY");
});

const did = "did:plc:bot";
const repo = "did:plc:demo";
const manifest = "at://" + repo + "/org.tangled.repo.manifest/self";
const ticket = "at://" + repo + "/org.tangled.track.ticket/";

test("Tangled follows the configured remote, patch commits and maintainer status", async () => {
  const { root, write } = initTangledGitRepo();
  git(root, "remote", "rename", "origin", "forge");
  git(root, "checkout", "-qb", "release");
  function push(version: string) {
    write("package.json", { name: "tangled-demo", version });
    git(root, "commit", "-qam", "Version packages");
    git(root, "push", "-q", "forge", "release");
    git(root, "checkout", "-q", "main");
  }
  push("1.1.0");
  const patches: Array<{
    head: { oid: string };
    base: { oid: string };
    sourceBranch: string;
    sourceRepo: string;
  }> = [];
  const pulls: Array<{ uri: string; cid: string; state: string; value: Record<string, unknown> }> =
    [];
  let edits = 0;
  let rejectPatch = false;
  const send: ProviderFetch = async (url, init) => {
    const { host, pathname, searchParams } = new URL(url);
    const method = pathname.slice("/xrpc/".length);
    const input = init.body && JSON.parse(String(init.body));
    const auth = new Headers(init.headers).get("authorization");
    if (host === "public.api.bsky.app") return Response.json({ did });
    if (host === "plc.directory")
      return Response.json({
        service: [{ id: "#atproto_pds", serviceEndpoint: "https://pds.example" }],
      });
    if (method === "com.atproto.server.createSession") {
      expect(host).toBe("pds.example");
      expect(input).toEqual({ identifier: "bot.example", password: "secret" });
      return Response.json({ did, accessJwt: "session" });
    }
    if (method === "com.atproto.server.getServiceAuth") {
      expect(host).toBe("pds.example");
      expect(auth).toBe("Bearer session");
      expect(searchParams.get("aud")).toBe(repo);
      return Response.json({ token: "token-" + searchParams.get("lxm") });
    }
    if (host === "api.tangled.org") {
      expect(auth).toBeNull();
      if (method === "org.tangled.repo.getRepoByName")
        return Response.json({ uri: manifest, knot: "knot.example" });
      if (method === "org.tangled.repo.listPulls") {
        expect(searchParams.get("author")).toBe(did);
        expect(searchParams.get("subject")).toBe(repo);
        expect(searchParams.get("status")).toBe("open");
        return Response.json(
          searchParams.has("cursor") ? { items: pulls } : { items: [], cursor: "next" },
        );
      }
      if (method === "org.tangled.temp.review.listPatches") {
        const latest = patches.at(-1)!;
        return Response.json({
          items: [
            {
              value: {
                ...latest,
                source: { repo: latest.sourceRepo, branch: latest.sourceBranch },
              },
            },
          ],
        });
      }
    }
    expect(host).toBe("knot.example");
    expect(auth).toBe("Bearer token-" + method);
    expect(input.repo).toBe(repo);
    if (method === "com.atproto.repo.createRecord") {
      const uri = ticket + (pulls.length + 1);
      expect(input.collection).toBe("org.tangled.track.ticket");
      pulls.push({ uri, cid: "original", state: "open", value: input.record });
      return Response.json({ uri, cid: "original" });
    }
    if (method === "com.atproto.repo.putRecord") {
      expect(input.swapRecord).toBe("original");
      pulls[0]!.value = input.record;
      edits++;
      return Response.json({ uri: ticket + 1, cid: "edited" });
    }
    if (method === "org.tangled.review.submitPatch") {
      if (rejectPatch) return new Response(null, { status: 409 });
      patches.push(input.patch);
      return Response.json({ uri: "patch", cid: "saved" });
    }
    if (method === "com.atproto.repo.deleteRecord") {
      expect(input.rkey).toBe("3");
      expect(input.swapRecord).toBe("original");
      pulls.pop();
      return Response.json({});
    }
    throw new Error("Unexpected request " + url);
  };
  const provider = tangled(
    root,
    send,
    {
      TANGLED_HANDLE: "bot.example",
      TANGLED_APP_PASSWORD: "secret",
      TANGLED_REPOSITORY: "bot.example/demo",
      TANGLED_REMOTE: "unused",
    },
    { remote: "forge" },
  );
  const pull = (body = "notes") => provider.pull("main", "release", body);
  const first = await pull();
  expect(first).toBe("https://tangled.org/bot.example/demo/pulls/1");
  expect(await pull()).toBe(first);
  expect(edits).toBe(0);
  expect(await pull("updated")).toBe(first);
  expect(edits).toBe(1);
  expect(patches).toHaveLength(1);
  git(root, "checkout", "-q", "release");
  push("1.2.0");
  expect(await pull("updated")).toBe(first);
  expect(patches).toHaveLength(2);
  expect(patches[1]!.head.oid).toBe(git(root, "rev-parse", "release").trim());
  expect(patches[1]!.base.oid).toBe(git(root, "rev-parse", "main").trim());
  pulls[0]!.state = "merged";
  pulls[0]!.value["x-tngl-editor"] = "did:plc:maintainer";
  expect(await pull()).toEndWith("/pulls/2");
  pulls[1]!.state = "closed";
  rejectPatch = true;
  await expect(pull()).rejects.toThrow("HTTP 409");
  expect(pulls).toHaveLength(2);
});

test("CLI creates a Tangled PR and pushes tags without an app password", async () => {
  const writes: string[] = [];
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url!, "http://127.0.0.1");
    res.setHeader("Content-Type", "application/json");
    function respond(value: unknown) {
      res.end(JSON.stringify(value));
    }
    if (pathname === "/tangled-demo")
      return respond({
        name: "tangled-demo",
        versions: { "1.1.0": { name: "tangled-demo", version: "1.1.0" } },
        "dist-tags": { latest: "1.1.0" },
      });
    if (pathname.endsWith("/com.atproto.server.createSession"))
      return respond({ did, accessJwt: "session" });
    if (pathname.endsWith("/com.atproto.server.getServiceAuth")) return respond({ token: "token" });
    if (pathname.endsWith("/org.tangled.repo.getRepoByName"))
      return respond({ uri: manifest, knot: req.headers.host });
    if (pathname.endsWith("/org.tangled.repo.listPulls")) return respond({ items: [] });
    if (req.method === "POST") {
      writes.push(pathname);
      return respond({ uri: ticket + 1, cid: "cid" });
    }
    res.writeHead(404);
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const api = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
    const { root } = initTangledGitRepo({
      "package.json": {
        name: "tangled-demo",
        version: "1.0.0",
        publishConfig: { registry: api + "/" },
      },
      "deltra.yaml": `provider:
  type: tangled
  pdsUrl: ${api}
groups:
  default:
    packages: ["tangled-demo"]
`,
      ".deltra/feat.md": "---\ntangled-demo: minor\n---\nAdd Tangled support.\n",
    });
    async function run(...args: string[]) {
      const env = {
        ...process.env,
        CI: "true",
        TANGLED_HANDLE: "",
        TANGLED_APP_PASSWORD: "",
        TANGLED_REPOSITORY: "bot.example/demo",
        TANGLED_API_URL: api,
        TANGLED_URL: "https://tangled.org",
        TANGLED_PDS_URL: api,
      };
      if (args[0] === "release-pr")
        Object.assign(env, { TANGLED_HANDLE: "bot.example", TANGLED_APP_PASSWORD: "secret" });
      const proc = Bun.spawn(
        [
          process.execPath,
          "run",
          "--bun",
          fileURLToPath(new URL("../src/cli/index.ts", import.meta.url)),
          ...args,
          "--json",
        ],
        { cwd: root, env, stdout: "pipe", stderr: "pipe" },
      );
      const out = await new Response(proc.stdout).text();
      expect(await proc.exited, out).toBe(0);
      return JSON.parse(out);
    }
    expect((await run("release-pr")).url).toEndWith("/pulls/1");
    git(root, "merge", "--ff-only", "origin/deltra/release");
    await run("publish", "--release");
    expect(git(root, "ls-remote", "--tags", "origin")).toContain("refs/tags/v1.1.0");
    expect(writes).toEqual([
      "/xrpc/com.atproto.repo.createRecord",
      "/xrpc/org.tangled.review.submitPatch",
    ]);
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
}, 30000);
