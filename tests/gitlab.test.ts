import { test, expect } from "bun:test";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { extractGitLabProject, gitlab, resolveGitLabApiUrl } from "../src/providers/gitlab.js";
import { isProviderSecretEnvVar, resolveProvider } from "../src/providers/index.js";
import { packageManagerEnv } from "../src/ecosystems/javascript/packageManagerEnv.js";
import { readConfig } from "../src/config/readConfig.js";
import { git } from "../src/git/git.js";
import { project } from "./project.js";
import { cli } from "./cli.js";

test("GitLab ignores fork MRs when creating and updating a release MR", async () => {
  const fork = {
    iid: 4,
    source_project_id: 66,
    target_project_id: 7,
    description: "Fork changes",
    web_url: "fork-url",
  };
  const writes: string[] = [];
  const provider = gitlab(
    ".",
    async (url, options) => {
      if (options.method === "GET") {
        const local = { ...fork, iid: 5, source_project_id: 7, web_url: "local-url" };
        return Response.json(writes.length ? [fork, local] : [fork]);
      }
      writes.push(options.method + " " + new URL(url).pathname);
      return Response.json({ web_url: "local-url" });
    },
    { GITLAB_TOKEN: "test", GITLAB_PROJECT: "7" },
  );

  await provider.pull("main", "deltra/release", "v1");
  await provider.pull("main", "deltra/release", "v2");
  expect(writes).toEqual([
    "POST /api/v4/projects/7/merge_requests",
    "PUT /api/v4/projects/7/merge_requests/5",
  ]);
});

test("GitLab creates once, updates changed MR notes and reuses an existing release", async () => {
  const { root } = project();
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "git@gitlab.com:demo/subgroup/project.git");
  const writes: string[] = [];
  const payloads: unknown[] = [];
  let description = "";
  let title = "";
  let published = false;
  const provider = gitlab(
    root,
    async (url, options) => {
      expect(url).toStartWith("https://gitlab.com/api/v4/projects/demo%2Fsubgroup%2Fproject/");
      expect((options.headers as Record<string, string>)["PRIVATE-TOKEN"]).toBe("glpat-fake");
      if (options.method === "GET") {
        if (url.includes("/merge_requests?")) {
          const mr = { iid: 7, title, description, web_url: "mr-url" };
          return Response.json(
            description ? [{ ...mr, source_project_id: 1, target_project_id: 1 }] : [],
          );
        }
        return Response.json({}, { status: published ? 200 : 404 });
      }
      const parsed = JSON.parse(String(options.body));
      writes.push(options.method + " " + new URL(url).pathname);
      payloads.push(parsed);
      if (url.endsWith("/releases")) published = true;
      else {
        description = parsed.description;
        title = parsed.title ?? title;
      }
      return Response.json({ web_url: "mr-url" });
    },
    { GITLAB_TOKEN: "glpat-fake" },
  );

  for (const summary of ["v1", "v1", "v2"]) {
    expect(await provider.pull("main", "deltra/release", summary, "Version packages (core)")).toBe(
      "mr-url",
    );
  }
  for (let i = 0; i < 2; i++) {
    await provider.release("v1.0.0", "notes", false, "abc123", "true");
  }

  expect(writes).toEqual([
    "POST /api/v4/projects/demo%2Fsubgroup%2Fproject/merge_requests",
    "PUT /api/v4/projects/demo%2Fsubgroup%2Fproject/merge_requests/7",
    "POST /api/v4/projects/demo%2Fsubgroup%2Fproject/releases",
  ]);
  expect(payloads[0]).toEqual({
    source_branch: "deltra/release",
    target_branch: "main",
    title: "Version packages (core)",
    description: "v1",
  });
  expect(payloads[1]).toEqual({
    title: "Version packages (core)",
    description: "v2",
  });
  expect(payloads[2]).toEqual({
    tag_name: "v1.0.0",
    name: "v1.0.0",
    description: "notes",
    ref: "abc123",
  });
});

test("GitLab supports CI_JOB_TOKEN, CI_PROJECT_PATH/ID, and self-hosted base URLs", async () => {
  const { root } = project();
  const seen: { url: string; headers: Record<string, string> }[] = [];

  const provider = gitlab(
    root,
    async (url, options) => {
      seen.push({ url, headers: options.headers as Record<string, string> });
      if (options.method === "GET") return Response.json({}, { status: 404 });
      return Response.json({ tag_name: "v1.0.0" });
    },
    {
      CI_JOB_TOKEN: "job-secret",
      CI_PROJECT_ID: "42",
      CI_SERVER_URL: "https://gitlab.internal.example/",
    },
  );

  await expect(provider.pull("main", "deltra/release", "notes")).rejects.toThrow(
    "Set GITLAB_TOKEN",
  );
  expect(seen).toHaveLength(0);
  await provider.release("v1.0.0", "Release notes", false, "deadbeef");
  expect(seen[0]?.url).toBe("https://gitlab.internal.example/api/v4/projects/42/releases/v1.0.0");
  expect(seen[0]?.headers["JOB-TOKEN"]).toBe("job-secret");
  expect(seen[0]?.headers["PRIVATE-TOKEN"]).toBeUndefined();
});

test("GitLab prefers GITLAB_TOKEN over CI_JOB_TOKEN and reports missing auth or HTTP errors", async () => {
  const { root } = project();
  expect(() => gitlab(root, fetch, { CI_PROJECT_PATH: "org/repo" })).toThrow(
    "Set GITLAB_TOKEN or CI_JOB_TOKEN.",
  );

  let usedHeader: Record<string, string> | undefined;
  const provider = gitlab(
    root,
    async (_url, options) => {
      usedHeader = options.headers as Record<string, string>;
      return new Response("forbidden", { status: 403 });
    },
    { GITLAB_TOKEN: "pat", CI_JOB_TOKEN: "job", CI_PROJECT_PATH: "org/repo" },
  );

  await expect(provider.pull("main", "deltra/release", "body")).rejects.toThrow(
    "GitLab GET /merge_requests?state=opened&source_branch=deltra%2Frelease&target_branch=main failed (HTTP 403). Check project permissions.",
  );
  expect(usedHeader?.["PRIVATE-TOKEN"]).toBe("pat");
  expect(usedHeader?.["JOB-TOKEN"]).toBeUndefined();
});

test("extractGitLabProject parses SSH, HTTPS, ssh://, and nested subgroup remotes", () => {
  expect(extractGitLabProject("git@gitlab.com:acme/app.git")).toBe("acme/app");
  expect(extractGitLabProject("git@gitlab.example.com:acme/sub/deep/app.git")).toBe(
    "acme/sub/deep/app",
  );
  expect(extractGitLabProject("https://gitlab.example.com/acme/sub/app.git")).toBe("acme/sub/app");
  expect(extractGitLabProject("ssh://git@gitlab.example.com:2222/acme/sub/app.git")).toBe(
    "acme/sub/app",
  );
  expect(extractGitLabProject("not-a-valid-remote")).toBeUndefined();
});

test("resolveGitLabApiUrl follows env and config precedence", () => {
  expect(resolveGitLabApiUrl({})).toBe("https://gitlab.com/api/v4");
  expect(resolveGitLabApiUrl({}, "https://gitlab.example.com/")).toBe(
    "https://gitlab.example.com/api/v4",
  );
  expect(resolveGitLabApiUrl({}, "https://gitlab.example.com/api/v4/")).toBe(
    "https://gitlab.example.com/api/v4",
  );
  expect(resolveGitLabApiUrl({ CI_SERVER_URL: "https://ci.example.com" })).toBe(
    "https://ci.example.com/api/v4",
  );
  expect(resolveGitLabApiUrl({ CI_API_V4_URL: "https://ci.example.com/api/v4/" })).toBe(
    "https://ci.example.com/api/v4",
  );
  expect(
    resolveGitLabApiUrl(
      { CI_API_V4_URL: "https://ci.example.com/api/v4" },
      "https://config.example.com",
    ),
  ).toBe("https://config.example.com/api/v4");
  expect(
    resolveGitLabApiUrl({ GITLAB_URL: "https://env.example.com" }, "https://config.example.com"),
  ).toBe("https://env.example.com/api/v4");
  expect(
    resolveGitLabApiUrl(
      {
        GITLAB_API_URL: "http://127.0.0.1:9999/api/v4",
        GITLAB_URL: "https://env.example.com",
      },
      "https://config.example.com",
    ),
  ).toBe("http://127.0.0.1:9999/api/v4");
});

test("provider config defaults to GitHub, supports shorthand and object syntax, and validates inputs", () => {
  const { root } = project();
  const groups = "groups:\n  default:\n    packages: [example]\n";
  expect(readConfig(root, groups).provider).toEqual({ type: "github" });
  expect(readConfig(root, "provider: gitlab\n" + groups).provider).toEqual({ type: "gitlab" });
  expect(
    readConfig(root, "provider:\n  type: gitlab\n  url: https://gitlab.example.com\n" + groups)
      .provider,
  ).toEqual({ type: "gitlab", url: "https://gitlab.example.com" });

  expect(() => readConfig(root, "provider: bitbucket\n" + groups)).toThrow("deltra.yaml");
  expect(() =>
    readConfig(root, "provider:\n  type: gitlab\n  url: ftp://gitlab.example.com\n" + groups),
  ).toThrow("deltra.yaml");
  expect(() => resolveProvider(root, { type: "github" }, "invalid")).toThrow(
    'Unknown provider "invalid".',
  );
  expect(isProviderSecretEnvVar("GITLAB_TOKEN")).toBe(true);
  expect(isProviderSecretEnvVar("gl_token")).toBe(true);
  expect(isProviderSecretEnvVar("CI_JOB_TOKEN")).toBe(true);
  expect(
    packageManagerEnv({
      GITLAB_TOKEN: "glpat-secret",
      CI_JOB_TOKEN: "job-secret",
      NODE_AUTH_TOKEN: "npm-token",
    }),
  ).toEqual({ NODE_AUTH_TOKEN: "npm-token" });
});

test("GitLab respects custom options.remote when resolving project path", async () => {
  const { root } = project();
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "git@gitlab.com:wrong/repo.git");
  git(root, "remote", "add", "upstream", "git@gitlab.example.com:acme/platform/sdk.git");
  let seenUrl = "";
  const provider = resolveProvider(
    root,
    { type: "gitlab", url: "https://gitlab.example.com", remote: "upstream" },
    undefined,
    async (url) => {
      seenUrl = url;
      return Response.json({}, { status: 200 });
    },
    { GITLAB_TOKEN: "glpat-fake" },
  );
  await provider.release("v1.0.0", "notes", false, "sha");
  expect(seenUrl).toBe(
    "https://gitlab.example.com/api/v4/projects/acme%2Fplatform%2Fsdk/releases/v1.0.0",
  );
});

test("resolveProvider does not forward a GitLab URL when overridden to GitHub", async () => {
  const { root } = project();
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "git@github.com:demo/project.git");
  let seenUrl = "";
  const provider = resolveProvider(
    root,
    { type: "gitlab", url: "https://gitlab.example.com" },
    "github",
    async (url) => {
      seenUrl = url;
      return Response.json([]);
    },
    { GH_TOKEN: "gh-token" },
  );
  await expect(provider.release("v1.0.0", "notes", false, "sha")).resolves.toBeUndefined();
  expect(seenUrl).toStartWith("https://api.github.com/repos/demo/project/");
});

test("CLI rejects invalid --provider flags and conflicting --github + --provider gitlab", () => {
  const { root } = project({
    "package.json": { name: "demo", version: "1.0.0" },
    "deltra.yaml": { groups: { default: { packages: ["demo"] } } },
  });
  const badPr = cli(root, "release-pr", "--provider", "unknown", "--json");
  expect(badPr.status).toBe(1);
  expect(JSON.parse(badPr.stdout).error).toContain('Unknown provider "unknown"');

  const conflict = cli(root, "publish", "--github", "--provider", "gitlab", "--dry-run", "--json");
  expect(conflict.status).toBe(1);
  expect(JSON.parse(conflict.stdout).error).toContain("Cannot combine --github with --provider");
});

test("CLI release-pr and publish --release work end-to-end with GitLab provider", async () => {
  const mrs: {
    iid: number;
    title: string;
    description: string;
    source_branch: string;
    target_branch: string;
  }[] = [];
  const releases: { tag_name: string; description: string; ref: string }[] = [];
  let registryDoc: unknown;

  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    res.setHeader("Content-Type", "application/json");
    const url = new URL(req.url!, "http://127.0.0.1");

    // GitLab API v4 routes
    if (url.pathname.endsWith("/merge_requests") && req.method === "GET") {
      const source = url.searchParams.get("source_branch");
      const target = url.searchParams.get("target_branch");
      res.end(
        JSON.stringify(
          mrs
            .filter((mr) => mr.source_branch === source && mr.target_branch === target)
            .map((mr) => ({
              ...mr,
              source_project_id: 1,
              target_project_id: 1,
              web_url: "https://gitlab.local/demo/pkg/-/merge_requests/" + mr.iid,
            })),
        ),
      );
      return;
    }
    if (url.pathname.endsWith("/merge_requests") && req.method === "POST") {
      const body = JSON.parse(raw);
      const created = { iid: mrs.length + 1, ...body };
      mrs.push(created);
      res.end(
        JSON.stringify({
          web_url: "https://gitlab.local/demo/pkg/-/merge_requests/" + created.iid,
        }),
      );
      return;
    }
    if (url.pathname.includes("/releases/") && req.method === "GET") {
      const tag = decodeURIComponent(url.pathname.split("/releases/")[1]!);
      const found = releases.find((r) => r.tag_name === tag);
      res.writeHead(found ? 200 : 404);
      res.end(JSON.stringify(found ?? { message: "404 Not Found" }));
      return;
    }
    if (url.pathname.endsWith("/releases") && req.method === "POST") {
      const body = JSON.parse(raw);
      releases.push(body);
      res.writeHead(201);
      res.end(JSON.stringify(body));
      return;
    }

    // Minimal local npm registry routes
    if (req.method === "PUT" && url.pathname === "/gitlab-demo") {
      registryDoc = JSON.parse(raw);
      res.writeHead(201);
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === "GET" && url.pathname === "/gitlab-demo") {
      res.writeHead(registryDoc ? 200 : 404);
      res.end(JSON.stringify(registryDoc ?? { error: "not found" }));
      return;
    }
    res.writeHead(404);
    res.end(JSON.stringify({ message: "Not found" }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const host = "127.0.0.1:" + (server.address() as AddressInfo).port;
    const baseUrl = "http://" + host;
    const bare = mkdtempSync(join(tmpdir(), "deltra-gitlab-remote-"));
    git(bare, "init", "--bare", "-q", "-b", "main");

    const { root } = project({
      "package.json": {
        name: "gitlab-demo",
        version: "1.0.0",
        publishConfig: { registry: baseUrl + "/" },
      },
      ".npmrc":
        "registry=" + baseUrl + "/\n//" + host + "/:_authToken=test-only\nfetch-retries=0\n",
      "deltra.yaml": `provider:
  type: gitlab
  url: ${baseUrl}
groups:
  default:
    packages: ["gitlab-demo"]
`,
      ".deltra/feat.md": "---\ngitlab-demo: minor\n---\nAdd GitLab support.\n",
    });
    git(root, "init", "-q", "-b", "main");
    git(root, "config", "user.name", "Deltra");
    git(root, "config", "user.email", "deltra@example.com");
    git(root, "config", "commit.gpgsign", "false");
    git(root, "remote", "add", "origin", bare);
    git(root, "add", ".");
    git(root, "commit", "-q", "-m", "initial");
    git(root, "push", "-q", "-u", "origin", "main");

    async function runCli(token: string, ...args: string[]) {
      const child = Bun.spawn(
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
            CI: "true",
            GITLAB_TOKEN: token,
            CI_JOB_TOKEN: "job-test",
            GITLAB_PROJECT: "demo/pkg",
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const [stdout, stderr, code] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      if (code !== 0) throw new Error(stderr || stdout);
      return JSON.parse(stdout);
    }

    for (const mode of ["single", "per-target"]) {
      await expect(runCli("", "release-pr", "--mode", mode)).rejects.toThrow("Set GITLAB_TOKEN");
      expect(git(root, "ls-remote", "--heads", "origin", "deltra/*")).toBe("");
    }
    const prData = await runCli("glpat-test", "release-pr");
    expect(prData.url).toBe("https://gitlab.local/demo/pkg/-/merge_requests/1");
    expect(mrs).toHaveLength(1);
    expect(mrs[0]?.source_branch).toBe("deltra/release");
    expect(mrs[0]?.target_branch).toBe("main");

    // 2. Merge release branch onto main
    git(root, "fetch", "origin", "deltra/release");
    git(root, "merge", "--ff-only", "FETCH_HEAD");
    git(root, "push", "-q", "origin", "main");

    // 3. Publish and create GitLab release (then verify retry is idempotent)
    const pubData = await runCli("", "publish", "--release");
    expect(pubData.packages[0]).toMatchObject({
      name: "gitlab-demo",
      version: "1.1.0",
      action: "publish",
    });
    expect(git(root, "ls-remote", "--tags", "origin")).toContain("v1.1.0");
    expect(releases).toHaveLength(1);
    expect(releases[0]?.tag_name).toBe("v1.1.0");
    expect(releases[0]?.description).toContain("Add GitLab support.");

    const retryData = await runCli("", "publish", "--release");
    expect(retryData.packages[0]).toMatchObject({ name: "gitlab-demo", action: "skip" });
    expect(releases).toHaveLength(1);
  } finally {
    server.close();
  }
}, 20000);
