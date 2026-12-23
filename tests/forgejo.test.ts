import { expect, test } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { readConfig } from "../src/config/readConfig.js";
import { packageManagerEnv } from "../src/ecosystems/javascript/packageManagerEnv.js";
import { git } from "../src/git/git.js";
import {
  forgejo,
  getProviderSecretEnvVars,
  isProviderSecretEnvVar,
  resolveProvider,
} from "../src/providers/index.js";
import { cli } from "./cli.js";
import { project } from "./project.js";

test("Codeberg creates once, updates changed notes, ignores fork PRs, and reuses an existing release", async () => {
  const { root } = project();
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "git@codeberg.org:demo/project.git");

  const writes: string[] = [];
  const payloads: unknown[] = [];
  let body = "";
  let title = "";
  let published = false;

  const provider = forgejo(
    root,
    async (url, options) => {
      expect(url).toStartWith("https://codeberg.org/api/v1/repos/demo/project/");
      expect((options.headers as Record<string, string>).Authorization).toBe("token cb-secret");
      if (options.method === "GET") {
        if (url.includes("/pulls?")) {
          return Response.json(
            body
              ? [
                  {
                    number: 98,
                    title: "Deleted fork PR",
                    body: "deleted-fork",
                    html_url: "deleted-fork-pr",
                    base: { ref: "main" },
                    head: { ref: "release", repo: null },
                  },
                  {
                    number: 99,
                    title: "Fork PR",
                    body: "fork",
                    html_url: "fork-pr",
                    base: { ref: "main" },
                    head: { ref: "release", repo: { full_name: "other/project" } },
                  },
                  {
                    number: 7,
                    title,
                    body,
                    html_url: "https://codeberg.org/demo/project/pulls/7",
                    base: { ref: "main" },
                    head: { ref: "release", repo: { full_name: "demo/project" } },
                  },
                ]
              : [],
          );
        }
        return Response.json({}, { status: published ? 200 : 404 });
      }
      const parsed = JSON.parse(String(options.body));
      writes.push(options.method + " " + new URL(url).pathname);
      payloads.push(parsed);
      if (url.endsWith("/releases")) published = true;
      else {
        body = parsed.body;
        title = parsed.title ?? title;
      }
      return Response.json({ html_url: "https://codeberg.org/demo/project/pulls/7" });
    },
    { CODEBERG_TOKEN: "cb-secret" },
    { type: "codeberg" },
  );

  for (const summary of ["v1", "v1", "v2"]) {
    expect(await provider.pull("main", "release", summary, "Version packages (core)")).toBe(
      "https://codeberg.org/demo/project/pulls/7",
    );
  }
  for (let i = 0; i < 2; i++) {
    await provider.release("v1.0.0", "notes", false, "abc123", "true");
  }

  expect(writes).toEqual([
    "POST /api/v1/repos/demo/project/pulls",
    "PATCH /api/v1/repos/demo/project/pulls/7",
    "POST /api/v1/repos/demo/project/releases",
  ]);
  expect(payloads[0]).toMatchObject({
    base: "main",
    head: "release",
    title: "Version packages (core)",
    body: "v1",
  });
  expect(payloads[2]).toEqual({
    tag_name: "v1.0.0",
    target_commitish: "abc123",
    name: "v1.0.0",
    body: "notes",
    draft: false,
    prerelease: false,
  });
});

test.each([10, 50])("Forgejo finds the release PR after a page of %i pulls", async (pageSize) => {
  const { root } = project();
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "https://git.example.com/team/app.git");

  const pages: string[] = [];
  const provider = forgejo(
    root,
    async (url, options) => {
      if (options.method === "GET" && url.includes("/pulls?")) {
        const page = new URL(url).searchParams.get("page")!;
        pages.push(page);
        if (page === "1") {
          return Response.json(
            Array.from({ length: pageSize }, (_, i) => ({
              number: i + 1,
              title: "PR " + i,
              body: "other",
              html_url: "https://git.example.com/team/app/pulls/" + (i + 1),
              base: { ref: "main" },
              head: { ref: "feature-" + i },
            })),
          );
        }
        return Response.json([
          {
            number: 51,
            title: "Version packages",
            body: "same-body",
            html_url: "https://git.example.com/team/app/pulls/51",
            base: { ref: "main" },
            head: { ref: "deltra/release" },
          },
        ]);
      }
      throw new Error("Unexpected write: " + options.method + " " + url);
    },
    { FORGEJO_TOKEN: "fj-secret" },
    { type: "forgejo" },
  );

  expect(await provider.pull("main", "deltra/release", "same-body")).toBe(
    "https://git.example.com/team/app/pulls/51",
  );
  expect(pages).toEqual(["1", "2"]);
});

test("Forgejo resolves self-hosted API URLs from config, env vars, and custom remotes", async () => {
  const { root } = project();
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "ssh://git@git.example.org:2222/org/lib.git");
  git(root, "remote", "add", "upstream", "https://codeberg.org/upstream/lib.git");

  const seenUrls: string[] = [];
  const mockSend = async (url: string) => {
    seenUrls.push(url);
    return Response.json({ html_url: "ok" });
  };

  // 1. Derived from SSH remote (uses https without SSH port)
  await forgejo(root, mockSend, { GITEA_TOKEN: "gt" }, { type: "gitea" }).release(
    "v1.0.0",
    "notes",
    true,
    "sha",
  );

  // 2. Custom remote option resolves repository and host from that remote
  await forgejo(
    root,
    mockSend,
    { CODEBERG_TOKEN: "cb" },
    { type: "codeberg", remote: "upstream" },
  ).release("v1.0.0", "notes", false, "sha");

  // 3. Config url without /api/v1 suffix
  await forgejo(
    root,
    mockSend,
    { FORGEJO_TOKEN: "fj" },
    { type: "forgejo", url: "https://code.internal.example/git/" },
  ).release("v1.0.0", "notes", false, "sha");

  // 4. Env var API URL with /api/v1 already present + repo override
  await forgejo(
    root,
    mockSend,
    {
      FORGEJO_TOKEN: "fj",
      FORGEJO_API_URL: "https://override.example/api/v1/",
      FORGEJO_REPOSITORY: "custom/repo",
    },
    { type: "forgejo", url: "https://ignored.example" },
  ).release("v1.0.0", "notes", false, "sha");

  expect(seenUrls).toEqual([
    "https://git.example.org/api/v1/repos/org/lib/releases/tags/v1.0.0",
    "https://codeberg.org/api/v1/repos/upstream/lib/releases/tags/v1.0.0",
    "https://code.internal.example/git/api/v1/repos/org/lib/releases/tags/v1.0.0",
    "https://override.example/api/v1/repos/custom/repo/releases/tags/v1.0.0",
  ]);
});

test("each forge uses only its own token, API URL, and repository", async () => {
  const { root } = project();
  const types = ["codeberg", "forgejo", "gitea"] as const;
  const env: NodeJS.ProcessEnv = {};
  for (const type of types) {
    const prefix = type.toUpperCase();
    env[`${prefix}_TOKEN`] = type;
    env[`${prefix}_API_URL`] = `https://${type}.example`;
    env[`${prefix}_REPOSITORY`] = `demo/${type}`;
  }

  for (const type of types) {
    const provider = resolveProvider(
      root,
      { type },
      undefined,
      async (url, options) => {
        expect(url).toBe(`https://${type}.example/api/v1/repos/demo/${type}/releases/tags/v1`);
        expect(new Headers(options.headers).get("authorization")).toBe(`token ${type}`);
        return Response.json({});
      },
      env,
    );
    await provider.release("v1", "notes", false, "sha");
  }
});

test("Forgejo surfaces clear errors for missing credentials, invalid repository, and HTTP failures", async () => {
  const { root } = project();
  git(root, "init", "-q");

  expect(() => forgejo(root, fetch, { CODEBERG_TOKEN: "secret" })).toThrow("Set FORGEJO_TOKEN.");
  expect(() => forgejo(root, fetch, { FORGEJO_TOKEN: "secret" })).toThrow(
    "Set FORGEJO_REPOSITORY to owner/repository.",
  );

  const failing = forgejo(
    root,
    async () => Response.json({ message: "forbidden" }, { status: 403 }),
    { CODEBERG_TOKEN: "secret", CODEBERG_REPOSITORY: "demo/pkg" },
    { type: "codeberg" },
  );
  await expect(failing.release("v1.0.0", "notes", false, "sha")).rejects.toThrow(
    "Codeberg GET /releases/tags/v1.0.0 failed (HTTP 403). Check repository permissions.",
  );
});

test("Codeberg/Forgejo/Gitea register config schema, secret stripping, and provider resolution", async () => {
  const { root } = project({
    "package.json": { name: "demo", version: "1.0.0" },
    "deltra.yaml": `provider:
  type: forgejo
  url: https://forge.example.com
  remote: upstream
groups:
  default:
    packages: ["demo"]
`,
  });
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "https://codeberg.org/demo/origin-repo.git");
  git(root, "remote", "add", "upstream", "https://codeberg.org/demo/upstream-repo.git");

  expect(readConfig(root).provider).toEqual({
    type: "forgejo",
    url: "https://forge.example.com",
    remote: "upstream",
  });

  // Registered secrets are stripped from package manager child processes
  expect(getProviderSecretEnvVars()).toEqual(
    expect.arrayContaining(["CODEBERG_TOKEN", "FORGEJO_TOKEN", "GITEA_TOKEN"]),
  );
  expect(isProviderSecretEnvVar("codeberg_token")).toBe(true);
  expect(
    packageManagerEnv({
      CODEBERG_TOKEN: "cb",
      FORGEJO_TOKEN: "fj",
      gitea_token: "gt",
      NODE_AUTH_TOKEN: "npm",
    }),
  ).toEqual({ NODE_AUTH_TOKEN: "npm" });

  // Default remains GitHub even when origin points to codeberg.org
  const defaultUrls: string[] = [];
  await resolveProvider(
    root,
    undefined,
    undefined,
    async (url) => {
      defaultUrls.push(url);
      return Response.json({});
    },
    { GH_TOKEN: "gh-secret" },
  ).release("v1.0.0", "notes", false, "sha");
  expect(defaultUrls[0]).toStartWith("https://api.github.com/repos/demo/origin-repo/");

  // Configured forgejo forwards url and remote
  const configUrls: string[] = [];
  await resolveProvider(
    root,
    readConfig(root).provider,
    undefined,
    async (url) => {
      configUrls.push(url);
      return Response.json({});
    },
    { FORGEJO_TOKEN: "fj-secret" },
  ).release("v1.0.0", "notes", false, "sha");
  expect(configUrls[0]).toStartWith("https://forge.example.com/api/v1/repos/demo/upstream-repo/");

  // CLI override to codeberg drops forgejo's custom url/remote and targets origin
  const cliUrls: string[] = [];
  await resolveProvider(
    root,
    readConfig(root).provider,
    "codeberg",
    async (url) => {
      cliUrls.push(url);
      return Response.json({});
    },
    { CODEBERG_TOKEN: "cb-secret" },
  ).release("v1.0.0", "notes", false, "sha");
  expect(cliUrls[0]).toStartWith("https://codeberg.org/api/v1/repos/demo/origin-repo/");

  // Check rejects conflicting --github and --provider codeberg
  const conflict = cli(root, "publish", "--github", "--provider", "codeberg", "--json");
  expect(conflict.status).toBe(1);
  expect(JSON.parse(conflict.stdout).error).toContain("Cannot combine --github with --provider");
});

test("release-pr and publish --release work end-to-end with Codeberg/Forgejo on loopback", async () => {
  let prBody = "";
  let pulls = 0;
  let releases = 0;
  let metadata: unknown;

  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const path = req.url!;
    const send = (data: unknown, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };

    if (path.startsWith("/api/v1/repos/demo/project/")) {
      if (req.headers.authorization !== "token cb-fixture") return send({}, 403);
      if (path.includes("/pulls")) {
        if (req.method === "GET") {
          return send(
            prBody
              ? [
                  {
                    number: pulls,
                    title: "Version packages",
                    body: prBody,
                    html_url: "http://codeberg.local/demo/project/pulls/1",
                    base: { ref: "main" },
                    head: { ref: "deltra/release", repo: { full_name: "demo/project" } },
                  },
                ]
              : [],
          );
        }
        if (req.method === "POST") pulls++;
        prBody = JSON.parse(raw).body;
        return send({ html_url: "http://codeberg.local/demo/project/pulls/1" });
      }
      if (path.includes("/releases/tags/")) {
        return send({}, releases ? 200 : 404);
      }
      if (path.endsWith("/releases") && req.method === "POST") {
        releases++;
        return send({ id: releases });
      }
    }

    if (req.method === "PUT") {
      metadata = JSON.parse(raw);
      return send({ ok: true }, 201);
    }
    return send(metadata ?? { error: "not found" }, metadata ? 200 : 404);
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const host = "127.0.0.1:" + (server.address() as AddressInfo).port;
    const baseUrl = "http://" + host;
    const { root } = project({
      "package.json": {
        name: "deltra-codeberg-flow",
        version: "1.0.0",
        publishConfig: { registry: baseUrl + "/" },
      },
      "deltra.yaml": `provider:
  type: forgejo
  url: ${baseUrl}
groups:
  default:
    packages: ["deltra-codeberg-flow"]
`,
      ".npmrc": `registry=${baseUrl}/\n//${host}/:_authToken=test-only\nfetch-retries=0\n`,
      ".deltra/feat.md": "---\ndeltra-codeberg-flow: minor\n---\nAdd Forgejo support.\n",
    });

    const remote = project().root + "/remote.git";
    const run = (command: string, ...args: string[]) => git(root, command, ...args);
    run("init", "--bare", remote);
    run("init", "-b", "main");
    run("config", "user.name", "Test");
    run("config", "user.email", "test@example.com");
    run("config", "commit.gpgsign", "false");
    run("remote", "add", "origin", remote);
    run("add", ".");
    run("commit", "-qm", "Init");
    run("push", "origin", "main");

    async function runCli(...args: string[]) {
      const proc = Bun.spawn(
        [
          process.execPath,
          "run",
          "--bun",
          fileURLToPath(new URL("../src/cli/index.ts", import.meta.url)),
          ...args,
          "--json",
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            FORGEJO_TOKEN: "cb-fixture",
            FORGEJO_REPOSITORY: "demo/project",
            CI: "true",
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const data = JSON.parse(await new Response(proc.stdout).text());
      expect(await proc.exited).toBe(data.error ? 1 : 0);
      return data;
    }

    const prRes = await runCli("release-pr");
    expect(prRes.url).toBe("http://codeberg.local/demo/project/pulls/1");
    expect(pulls).toBe(1);
    expect(prBody).toContain("Add Forgejo support.");

    run("fetch", "origin", "deltra/release");
    run("merge", "--ff-only", "FETCH_HEAD");
    run("push", "origin", "main");

    const pubRes = await runCli("publish", "--release");
    expect(pubRes.tags).toEqual(["v1.1.0"]);
    expect(releases).toBe(1);
  } finally {
    server.close();
  }
}, 30000);
