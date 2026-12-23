import { expect, test } from "bun:test";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readConfig } from "../src/config/readConfig.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";
import { FileSet } from "../src/execution/fileSet.js";
import { git } from "../src/git/git.js";
import { planTags } from "../src/git/planTags.js";
import { releaseBranch } from "../src/git/releaseBranch.js";
import {
  DEFAULT_PROVIDER,
  PROVIDER_TYPES,
  createProvider,
  extractRemoteHost,
  getProviderSecretEnvVars,
  isProviderSecretEnvVar,
  isProviderType,
  normalizeProviderConfig,
  parseProviderType,
  resolveProvider,
  resolveProviderConfig,
} from "../src/providers/index.js";
import { cli } from "./cli.js";
import { project } from "./project.js";

test.each([
  ["https://github.com/owner/repo.git", { protocol: "https:", host: "github.com" }],
  ["http://git.internal:8080/owner/repo.git", { protocol: "http:", host: "git.internal:8080" }],
  ["ssh://git@codeberg.org:2222/owner/repo.git", { protocol: "https:", host: "codeberg.org" }],
  ["git://forge.example.com/owner/repo.git", { protocol: "https:", host: "forge.example.com" }],
  ["git@github.com:owner/repo.git", { protocol: "https:", host: "github.com" }],
  ["gitlab.example.com:group/sub/repo.git", { protocol: "https:", host: "gitlab.example.com" }],
  ["file:///tmp/repo.git", null],
  ["C:\\repos\\project.git", null],
  ["D:/repos/project.git", null],
  ["", null],
  ["   ", null],
  ["/local/path/repo.git", null],
] as const)("extractRemoteHost parses %s", (remoteUrl, expected) => {
  expect(extractRemoteHost(remoteUrl)).toEqual(expected);
});

test("provider registry defaults to GitHub and validates provider names", () => {
  expect(DEFAULT_PROVIDER).toBe("github");
  expect(PROVIDER_TYPES).toEqual(["github", "codeberg", "forgejo", "gitea", "tangled", "gitlab"]);
  expect(isProviderType("github")).toBe(true);
  expect(isProviderType("codeberg")).toBe(true);
  expect(isProviderType("forgejo")).toBe(true);
  expect(isProviderType("gitea")).toBe(true);
  expect(isProviderType("tangled")).toBe(true);
  expect(isProviderType("gitlab")).toBe(true);
  expect(isProviderType("unknown")).toBe(false);
  expect(parseProviderType("gitlab")).toBe("gitlab");
  expect(parseProviderType("github")).toBe("github");
  expect(parseProviderType("tangled")).toBe("tangled");
  expect(() => parseProviderType("unknown")).toThrow(
    'Unknown provider "unknown". Supported providers: github, codeberg, forgejo, gitea, tangled, gitlab.',
  );
  expect(normalizeProviderConfig()).toEqual({ type: "github" });
  expect(normalizeProviderConfig("github")).toEqual({ type: "github" });
  expect(
    normalizeProviderConfig({
      type: "github",
      url: "https://ghe.example.com/api/v3",
      remote: "upstream",
    }),
  ).toEqual({
    type: "github",
    url: "https://ghe.example.com/api/v3",
    remote: "upstream",
  });
});

test("resolveProviderConfig preserves options for matching overrides and rejects unknown providers", () => {
  const configured = {
    type: "github" as const,
    url: "https://ghe.example.com/api/v3",
    remote: "upstream",
  };
  expect(resolveProviderConfig(configured)).toEqual(configured);
  expect(resolveProviderConfig(configured, "github")).toEqual(configured);
  expect(() => resolveProviderConfig(configured, "other")).toThrow('Unknown provider "other"');
});

test("provider registry exposes GitHub secret environment variables case-insensitively", () => {
  expect(getProviderSecretEnvVars()).toContain("GH_TOKEN");
  expect(getProviderSecretEnvVars()).toContain("GITHUB_TOKEN");
  expect(isProviderSecretEnvVar("gh_token")).toBe(true);
  expect(isProviderSecretEnvVar("GITHUB_ENTERPRISE_TOKEN")).toBe(true);
  expect(isProviderSecretEnvVar("NODE_AUTH_TOKEN")).toBe(false);
});

test("createProvider and resolveProvider forward custom url and remote to GitHub", async () => {
  const { root } = project({
    "package.json": { name: "demo", version: "1.0.0" },
    "deltra.yaml": `provider:
  type: github
  url: https://ghe.example.com/api/v3
  remote: upstream
groups:
  default:
    packages: ["demo"]
`,
  });
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "git@github.com:wrong/repo.git");
  git(root, "remote", "add", "upstream", "git@ghe.example.com:acme/sdk.git");

  const config = readConfig(root);
  expect(config.provider).toEqual({
    type: "github",
    url: "https://ghe.example.com/api/v3",
    remote: "upstream",
  });

  const urls: string[] = [];
  const provider = resolveProvider(
    root,
    config.provider,
    undefined,
    async (url) => {
      urls.push(url);
      return Response.json(
        url.includes("/pulls?") ? [] : { html_url: "https://ghe.example.com/pr/1" },
      );
    },
    { GH_TOKEN: "fixture" },
  );
  expect(await provider.pull("main", "deltra/release", "notes")).toBe(
    "https://ghe.example.com/pr/1",
  );
  expect(urls[0]).toStartWith("https://ghe.example.com/api/v3/repos/acme/sdk/pulls?");

  // GITHUB_API_URL still takes precedence over deltra.yaml provider.url when explicitly set.
  const envUrls: string[] = [];
  const envProvider = createProvider(
    root,
    config.provider,
    async (url) => {
      envUrls.push(url);
      return Response.json(url.includes("/pulls?") ? [] : { html_url: "pr" });
    },
    { GH_TOKEN: "fixture", GITHUB_API_URL: "https://override.example.com/api/v3" },
  );
  await envProvider.pull("main", "deltra/release", "notes");
  expect(envUrls[0]).toStartWith("https://override.example.com/api/v3/repos/acme/sdk/pulls?");
});

test("releaseBranch and planTags operate against a configured non-origin remote", () => {
  const remote = project().root + "/upstream.git";
  const { root } = project({
    "package.json": { name: "demo", version: "1.0.0" },
    "deltra.yaml": `provider:
  type: github
  remote: upstream
groups:
  default:
    packages: ["demo"]
`,
  });
  git(root, "init", "--bare", remote);
  git(root, "init", "-b", "main");
  git(root, "config", "user.name", "Test");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "commit.gpgsign", "false");
  git(root, "remote", "add", "upstream", remote);
  git(root, "add", ".");
  git(root, "commit", "-qm", "Init");
  git(root, "push", "upstream", "main");

  const files = new FileSet(root);
  files.set("CHANGELOG.md", "# demo\n\n## 1.0.0\n");
  releaseBranch(root, "main", "deltra/release", files, "Version packages", "upstream");
  expect(
    git(root, "ls-remote", "--heads", "upstream", "refs/heads/deltra/release").trim(),
  ).not.toBe("");

  const planned = planTags(readProject(root), true, new Set(["demo"]), "upstream");
  expect(planned.tags).toEqual(["v1.0.0"]);
  expect(planned.releases).toHaveLength(1);
});

test("CLI validates --provider on release-pr and --release/--github/--provider on publish", () => {
  const remote = project().root + "/origin.git";
  const { root } = project({
    "package.json": { name: "demo", version: "1.0.0" },
    "deltra.yaml": { groups: { default: { packages: ["demo"] } } },
    ".deltra/note.md": "---\ndemo: patch\n---\nFix bug.\n",
  });
  git(root, "init", "--bare", remote);
  git(root, "init", "-b", "main");
  git(root, "config", "user.name", "Test");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "commit.gpgsign", "false");
  git(root, "remote", "add", "origin", remote);
  git(root, "add", ".");
  git(root, "commit", "-qm", "Init");
  git(root, "push", "origin", "main");

  const badPr = cli(root, "release-pr", "--dry-run", "--provider", "unknown", "--json");
  expect(badPr.status).toBe(1);
  expect(JSON.parse(badPr.stdout).error).toContain('Unknown provider "unknown"');

  const okPr = cli(root, "release-pr", "--dry-run", "--provider", "github", "--json");
  expect(okPr.status, okPr.stdout).toBe(0);

  const conflict = cli(root, "publish", "--dry-run", "--github", "--provider", "gitlab", "--json");
  expect(conflict.status).toBe(1);
  expect(JSON.parse(conflict.stdout).error).toContain("Cannot combine --github with --provider");

  const badPublish = cli(root, "publish", "--dry-run", "--provider", "unknown", "--json");
  expect(badPublish.status).toBe(1);
  expect(JSON.parse(badPublish.stdout).error).toContain('Unknown provider "unknown"');

  // Verify --github --provider github is accepted (does not conflict)
  writeFileSync(join(root, "package.json"), '{"name":"demo","version":"1.0.0","private":true}');
  git(root, "add", "package.json");
  git(root, "commit", "-qm", "Private");
  const githubAlias = cli(
    root,
    "publish",
    "--dry-run",
    "--github",
    "--provider",
    "github",
    "--json",
  );
  expect(githubAlias.status, githubAlias.stdout).toBe(0);

  // Verify snapshots are rejected with --release
  writeFileSync(join(root, "package.json"), '{"name":"demo","version":"1.0.0-snapshot.abc.0"}');
  const snapshotRelease = cli(root, "publish", "--dry-run", "--release", "--json");
  expect(snapshotRelease.status).toBe(1);
  expect(JSON.parse(snapshotRelease.stdout).error).toContain(
    "Publish snapshots without Git tags or forge releases.",
  );
});

test("release-pr end-to-end honors provider.url and provider.remote from deltra.yaml", async () => {
  const requests: { method: string; url: string }[] = [];
  const server = createServer(async (req, res) => {
    for await (const _chunk of req) {
      // Drain request body before replying.
    }
    requests.push({ method: req.method ?? "", url: req.url ?? "" });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify(
        req.method === "GET" ? [] : { html_url: "https://ghe.example.com/acme/sdk/pull/1" },
      ),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const api = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
    const remote = project().root + "/upstream.git";
    const { root } = project({
      "package.json": { name: "demo", version: "1.0.0" },
      "deltra.yaml": `provider:
  type: github
  url: ${api}
  remote: upstream
groups:
  default:
    packages: ["demo"]
`,
      ".deltra/feat.md": "---\ndemo: minor\n---\nAdd feature.\n",
    });
    git(root, "init", "--bare", remote);
    git(root, "init", "-b", "main");
    git(root, "config", "user.name", "Test");
    git(root, "config", "user.email", "test@example.com");
    git(root, "config", "commit.gpgsign", "false");
    git(root, "remote", "add", "upstream", remote);
    git(root, "add", ".");
    git(root, "commit", "-qm", "Init");
    git(root, "push", "upstream", "main");

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GH_TOKEN: "fixture",
      GITHUB_REPOSITORY: "acme/sdk",
      CI: "true",
    };
    delete env.GITHUB_API_URL;
    const proc = Bun.spawn(
      [
        process.execPath,
        "run",
        "--bun",
        fileURLToPath(new URL("../src/cli/index.ts", import.meta.url)),
        "release-pr",
        "--json",
      ],
      { cwd: root, env, stdout: "pipe", stderr: "pipe" },
    );
    const out = JSON.parse(await new Response(proc.stdout).text());
    const code = await proc.exited;
    expect(code).toBe(0);
    expect(out.url).toBe("https://ghe.example.com/acme/sdk/pull/1");
    expect(requests.map((r) => `${r.method} ${r.url.split("?")[0]}`)).toEqual([
      "GET /repos/acme/sdk/pulls",
      "POST /repos/acme/sdk/pulls",
    ]);
    expect(
      git(root, "ls-remote", "--heads", "upstream", "refs/heads/deltra/release").trim(),
    ).not.toBe("");
  } finally {
    server.close();
  }
});
