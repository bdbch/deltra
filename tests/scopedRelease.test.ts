import { test, expect } from "bun:test";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./project.js";
import { cli } from "./cli.js";
import { git } from "../src/git/git.js";
import { planTags } from "../src/git/planTags.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";
import { sanitizeBranchSegment } from "../src/execution/targets.js";

function initRemoteRepo(root: string) {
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
}

async function runCli(root: string, api: string, ...args: string[]) {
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
        GH_TOKEN: "fixture",
        GITHUB_REPOSITORY: "demo/monorepo",
        GITHUB_API_URL: api,
        CI: "true",
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const out = JSON.parse(await new Response(proc.stdout).text());
  const code = await proc.exited;
  return { code, out };
}

test("scoped version and status isolate one group or standalone package and trim multi-package notes", () => {
  const { root } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    "deltra.yaml": {
      groups: {
        review: { packages: ["@acme/review-core", "@acme/review-ui"], versioning: "fixed" },
        ai: { packages: ["@acme/ai-core"], versioning: "fixed", prerelease: "beta" },
        ext: { packages: ["@acme/ext"] },
      },
    },
    "packages/review-core/package.json": { name: "@acme/review-core", version: "1.0.0" },
    "packages/review-ui/package.json": { name: "@acme/review-ui", version: "1.0.0" },
    "packages/ai-core/package.json": { name: "@acme/ai-core", version: "1.0.0" },
    "packages/ext/package.json": { name: "@acme/ext", version: "1.0.0" },
    ".deltra/shared.md":
      '---\n"@acme/review-core": patch\n"@acme/ai-core": minor\n---\n\nShared fix across groups.\n',
    ".deltra/ext.md": '---\n"@acme/ext": minor\n---\n\nAdd standalone extension command.\n',
  });

  // Reject targeting a single member of a fixed group.
  const bad = cli(root, "version", "--package", "@acme/review-core", "--json");
  expect(bad.status).toBe(1);
  expect(JSON.parse(bad.stdout).error).toContain("Use --group review");

  // Reject combining --group and --package.
  const both = cli(root, "status", "--group", "review", "--package", "@acme/ext", "--json");
  expect(both.status).toBe(1);
  expect(JSON.parse(both.stdout).error).toContain("not both");

  // Status scoped to ai shows only ai prerelease.
  const aiStatus = cli(root, "status", "--group", "ai", "--json");
  expect(aiStatus.status).toBe(0);
  const aiPlan = JSON.parse(aiStatus.stdout);
  expect(aiPlan.releases.map((r: { name: string }) => r.name)).toEqual(["@acme/ai-core"]);
  expect(aiPlan.releases[0].newVersion).toBe("1.1.0-beta.0");
  expect(aiPlan.partial).toEqual(["shared.md"]);

  // Release ai (prerelease) first: trims shared.md instead of deleting it.
  const aiVersion = cli(root, "version", "--group", "ai", "--json");
  expect(aiVersion.status, aiVersion.stderr).toBe(0);
  expect(
    JSON.parse(readFileSync(join(root, "packages/ai-core/package.json"), "utf8")).version,
  ).toBe("1.1.0-beta.0");
  expect(
    JSON.parse(readFileSync(join(root, "packages/review-core/package.json"), "utf8")).version,
  ).toBe("1.0.0");
  expect(existsSync(join(root, ".deltra/shared.md"))).toBe(true);
  const trimmed = readFileSync(join(root, ".deltra/shared.md"), "utf8");
  expect(trimmed).toContain("@acme/review-core");
  expect(trimmed).not.toContain("@acme/ai-core");
  expect(trimmed).toContain("Shared fix across groups.");

  // Now release review: consumes the remaining entry and deletes shared.md.
  const reviewVersion = cli(root, "version", "--group", "review", "--json");
  expect(reviewVersion.status, reviewVersion.stderr).toBe(0);
  expect(
    JSON.parse(readFileSync(join(root, "packages/review-core/package.json"), "utf8")).version,
  ).toBe("1.0.1");
  expect(
    JSON.parse(readFileSync(join(root, "packages/review-ui/package.json"), "utf8")).version,
  ).toBe("1.0.1");
  expect(existsSync(join(root, ".deltra/shared.md"))).toBe(false);
  expect(existsSync(join(root, ".deltra/released.json"))).toBe(false);
  // Standalone ext note is still untouched.
  expect(existsSync(join(root, ".deltra/ext.md"))).toBe(true);

  // Release standalone package with --package.
  const extVersion = cli(root, "version", "--package", "@acme/ext", "--json");
  expect(extVersion.status, extVersion.stderr).toBe(0);
  expect(JSON.parse(readFileSync(join(root, "packages/ext/package.json"), "utf8")).version).toBe(
    "1.1.0",
  );
  expect(existsSync(join(root, ".deltra/ext.md"))).toBe(false);
});

test("cross-target dependency propagation updates dependent group after upstream group releases", () => {
  const { root } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    "deltra.yaml": {
      releasePr: { mode: "per-target" },
      groups: {
        core: { packages: ["@acme/core"], versioning: "fixed" },
        app: { packages: ["@acme/app"], versioning: "fixed" },
      },
    },
    "packages/core/package.json": { name: "@acme/core", version: "1.0.0" },
    "packages/app/package.json": {
      name: "@acme/app",
      version: "1.0.0",
      dependencies: { "@acme/core": "^1.0.0" },
    },
    ".deltra/breaking.md": '---\n"@acme/core": major\n---\n\nBreaking core rewrite.\n',
  });

  // First release core alone: app is untouched.
  const coreRes = cli(root, "version", "--group", "core", "--json");
  expect(coreRes.status, coreRes.stderr).toBe(0);
  expect(JSON.parse(readFileSync(join(root, "packages/core/package.json"), "utf8")).version).toBe(
    "2.0.0",
  );
  expect(JSON.parse(readFileSync(join(root, "packages/app/package.json"), "utf8")).version).toBe(
    "1.0.0",
  );
  expect(
    JSON.parse(readFileSync(join(root, "packages/app/package.json"), "utf8")).dependencies[
      "@acme/core"
    ],
  ).toBe("^1.0.0");

  // Next run detects app's out-of-range dependency on @acme/core@2.0.0.
  const preview = cli(root, "release-pr", "--dry-run", "--json");
  expect(preview.status, preview.stderr).toBe(0);
  const previewData = JSON.parse(preview.stdout);
  expect(previewData.mode).toBe("per-target");
  expect(previewData.targets).toHaveLength(1);
  expect(previewData.targets[0].target).toEqual({ kind: "group", name: "app" });
  expect(previewData.targets[0].releases[0].newVersion).toBe("1.0.1");
  expect(previewData.targets[0].edits[0].updates[0]).toMatchObject({
    name: "@acme/core",
    from: "^1.0.0",
    to: "^2.0.0",
  });

  // Apply app release: updates range and bumps version, then no pending releases remain.
  const appRes = cli(root, "version", "--group", "app", "--json");
  expect(appRes.status, appRes.stderr).toBe(0);
  const appPkg = JSON.parse(readFileSync(join(root, "packages/app/package.json"), "utf8"));
  expect(appPkg.version).toBe("1.0.1");
  expect(appPkg.dependencies["@acme/core"]).toBe("^2.0.0");

  const done = cli(root, "release-pr", "--dry-run", "--json");
  expect(done.status).toBe(0);
  expect(JSON.parse(done.stdout).targets).toEqual([]);
});

test("release-pr per-target mode creates separate branches and PRs, refreshes remaining PRs after merge, and respects global mode overrides", async () => {
  const prs = new Map<string, { number: number; title: string; body: string; url: string }>();
  let nextPr = 1;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const url = new URL(req.url!, "http://127.0.0.1");
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.method === "GET" && url.pathname.endsWith("/pulls")) {
      const head = url.searchParams.get("head")!.split(":")[1]!;
      const found = prs.get(head);
      res.end(
        JSON.stringify(
          found
            ? [{ number: found.number, title: found.title, body: found.body, html_url: found.url }]
            : [],
        ),
      );
      return;
    }
    if (req.method === "POST" && url.pathname.endsWith("/pulls")) {
      const payload = JSON.parse(raw);
      const entry = {
        number: nextPr++,
        title: payload.title,
        body: payload.body,
        url: "https://github.com/demo/monorepo/pull/" + (nextPr - 1),
      };
      prs.set(payload.head, entry);
      res.end(JSON.stringify({ html_url: entry.url }));
      return;
    }
    if (req.method === "PATCH" && url.pathname.includes("/pulls/")) {
      const num = Number(url.pathname.split("/").pop());
      const payload = JSON.parse(raw);
      for (const entry of prs.values()) {
        if (entry.number === num) {
          entry.title = payload.title ?? entry.title;
          entry.body = payload.body;
          res.end(JSON.stringify({ html_url: entry.url }));
          return;
        }
      }
    }
    res.end(JSON.stringify({}));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const api = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
    const { root } = project({
      "package.json": { private: true, workspaces: ["packages/*"] },
      "deltra.yaml": {
        releasePr: { mode: "per-target" },
        groups: {
          review: { packages: ["@acme/review-core"], versioning: "fixed" },
          ai: { packages: ["@acme/ai-core"], versioning: "fixed" },
          ext: { packages: ["@acme/ext"] },
        },
      },
      "packages/review-core/package.json": { name: "@acme/review-core", version: "1.0.0" },
      "packages/ai-core/package.json": { name: "@acme/ai-core", version: "1.0.0" },
      "packages/ext/package.json": { name: "@acme/ext", version: "1.0.0" },
      ".deltra/review.md": '---\n"@acme/review-core": patch\n---\n\nFix review anchoring.\n',
      ".deltra/ai.md": '---\n"@acme/ai-core": minor\n---\n\nAdd AI streaming.\n',
      ".deltra/ext.md": '---\n"@acme/ext": minor\n---\n\nAdd ext command.\n',
    });
    initRemoteRepo(root);

    // 1. Default run uses deltra.yaml releasePr.mode: per-target -> opens 3 PRs.
    const first = await runCli(root, api, "release-pr");
    expect(first.code).toBe(0);
    expect(first.out.mode).toBe("per-target");
    expect(first.out.targets.map((t: { branch: string }) => t.branch)).toEqual([
      "deltra/release/review",
      "deltra/release/ai",
      "deltra/release/ext",
    ]);
    expect(prs.get("deltra/release/review")?.title).toBe("Version packages (review)");
    expect(prs.get("deltra/release/review")?.body).toContain("Fix review anchoring.");
    expect(prs.get("deltra/release/review")?.body).not.toContain("Add AI streaming.");
    expect(prs.get("deltra/release/ai")?.title).toBe("Version packages (ai)");
    expect(prs.get("deltra/release/ext")?.title).toBe("Version packages (ext)");

    // 2. --mode single overrides deltra.yaml per-target to open one combined preview.
    const singlePreview = cli(root, "release-pr", "--mode", "single", "--dry-run", "--json");
    expect(singlePreview.status).toBe(0);
    const singleData = JSON.parse(singlePreview.stdout);
    expect(singleData.branch).toBe("deltra/release");
    expect(singleData.releases).toHaveLength(3);

    // 3. Merge ONLY deltra/release/review into main and rerun release-pr.
    git(root, "fetch", "origin", "deltra/release/review");
    git(root, "merge", "--ff-only", "FETCH_HEAD");
    git(root, "push", "origin", "main");
    prs.delete("deltra/release/review");

    const afterMerge = await runCli(root, api, "release-pr");
    expect(afterMerge.code).toBe(0);
    expect(afterMerge.out.targets.map((t: { branch: string }) => t.branch)).toEqual([
      "deltra/release/ai",
      "deltra/release/ext",
    ]);
    // Verify deltra/release/ai is rebased directly onto the new main HEAD.
    const mainSha = git(root, "rev-parse", "HEAD").trim();
    git(root, "fetch", "origin", "deltra/release/ai");
    const aiParent = git(root, "rev-parse", "FETCH_HEAD^").trim();
    expect(aiParent).toBe(mainSha);
    // And @acme/review-core on deltra/release/ai already has the merged 1.0.1 version.
    expect(git(root, "show", "FETCH_HEAD:packages/review-core/package.json")).toContain("1.0.1");
  } finally {
    server.close();
  }
});

test("planTags scopes tags and GitHub Releases to published packages, renders group templates, changelog bodies, and makeLatest", () => {
  const { root } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    "deltra.yaml": {
      groups: {
        core: {
          packages: ["@acme/core"],
          versioning: "fixed",
          releases: { tag: "v{version}", makeLatest: true },
        },
        review: {
          packages: ["@acme/review-core", "@acme/review-ui"],
          versioning: "fixed",
          releases: { tag: "{group}@{version}", makeLatest: false },
        },
        ext: {
          packages: ["@acme/ext"],
          releases: { tag: "{group}@{version}", makeLatest: false },
        },
      },
      releases: {
        strategy: "group",
        groupTag: "{group}@{version}",
      },
    },
    "packages/core/package.json": { name: "@acme/core", version: "2.0.0" },
    "packages/core/CHANGELOG.md": "# Changelog\n\n## 2.0.0\n\n- Core v2 release.\n",
    "packages/review-core/package.json": { name: "@acme/review-core", version: "1.1.0" },
    "packages/review-core/CHANGELOG.md": "# Changelog\n\n## 1.1.0\n\n- Fix review anchoring.\n",
    "packages/review-ui/package.json": { name: "@acme/review-ui", version: "1.1.0" },
    "packages/review-ui/CHANGELOG.md":
      "# Changelog\n\n## 1.1.0\n\n- Update @acme/review-core to 1.1.0.\n",
    "packages/ext/package.json": { name: "@acme/ext", version: "1.2.0" },
    "packages/ext/CHANGELOG.md": "# Changelog\n\n## 1.2.0\n\n- Add ext command.\n",
  });
  initRemoteRepo(root);
  const proj = readProject(root);

  // 1. Only review was published: core and ext must NOT be backfilled.
  const reviewPlan = planTags(proj, true, new Set(["@acme/review-core", "@acme/review-ui"]));
  expect(reviewPlan.tags).toEqual([
    "@acme/review-core@1.1.0",
    "@acme/review-ui@1.1.0",
    "review@1.1.0",
  ]);
  expect(reviewPlan.releases).toHaveLength(1);
  expect(reviewPlan.releases[0]).toEqual({
    tag: "review@1.1.0",
    body: "### @acme/review-core@1.1.0\n\n- Fix review anchoring.\n\n### @acme/review-ui@1.1.0\n\n- Update @acme/review-core to 1.1.0.",
    pre: false,
    makeLatest: "false",
  });

  // 2. Retry recovery: after tags were pushed at HEAD, published set is empty (skip on npm),
  //    but review's GitHub Release is still reconciled while core and ext stay untouched.
  git(
    root,
    "push",
    "origin",
    ...reviewPlan.tags.map((tag) => reviewPlan.sha + ":refs/tags/" + tag),
  );
  const retryPlan = planTags(proj, true, new Set());
  expect(retryPlan.tags).toEqual([]);
  expect(retryPlan.releases.map((r) => r.tag)).toEqual(["review@1.1.0"]);

  // 3. Publishing core uses v{version} and makeLatest: "true".
  const corePlan = planTags(proj, true, new Set(["@acme/core"]));
  expect(corePlan.tags).toEqual(["@acme/core@2.0.0", "v2.0.0"]);
  const coreRelease = corePlan.releases.find((r) => r.tag === "v2.0.0");
  expect(coreRelease).toEqual({
    tag: "v2.0.0",
    body: "- Core v2 release.",
    pre: false,
    makeLatest: "true",
  });

  // 4. Publishing independent ext group creates a clean ext group release.
  const extPlan = planTags(proj, true, new Set(["@acme/ext"]));
  expect(extPlan.tags).toEqual(["@acme/ext@1.2.0", "ext@1.2.0"]);
  const extRelease = extPlan.releases.find((r) => r.tag === "ext@1.2.0");
  expect(extRelease).toEqual({
    tag: "ext@1.2.0",
    body: "- Add ext command.",
    pre: false,
    makeLatest: "false",
  });
});

test("planTags recovers interrupted publish before tag push via HEAD version diff and rejects duplicate group tags", () => {
  const { root, write } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    "deltra.yaml": {
      groups: {
        review: { packages: ["@acme/review-core"], versioning: "fixed" },
        ai: { packages: ["@acme/ai-core"], versioning: "fixed" },
      },
      releases: {
        strategy: "group",
        groupTag: "{group}@{version}",
      },
    },
    "packages/review-core/package.json": { name: "@acme/review-core", version: "1.0.0" },
    "packages/ai-core/package.json": { name: "@acme/ai-core", version: "1.0.0" },
  });
  initRemoteRepo(root);

  // Commit a release bump ONLY for review (no tags pushed yet).
  write("packages/review-core/package.json", { name: "@acme/review-core", version: "1.0.1" });
  write("packages/review-core/CHANGELOG.md", "# Changelog\n\n## 1.0.1\n\n- Fix bug.\n");
  git(root, "add", ".");
  git(root, "commit", "-qm", "Version packages (review)");
  git(root, "push", "origin", "main");

  // Retry after npm already uploaded review@1.0.1 (published set is empty) and before tags were pushed:
  // review is recovered via HEAD vs HEAD^, while unchanged ai is NOT backfilled.
  const recovered = planTags(readProject(root), true, new Set());
  expect(recovered.tags).toEqual(["@acme/review-core@1.0.1", "review@1.0.1"]);
  expect(recovered.releases).toEqual([
    { tag: "review@1.0.1", body: "- Fix bug.", pre: false, makeLatest: "false" },
  ]);

  // Duplicate group release tag template without {group} fails explicitly.
  write("deltra.yaml", {
    groups: {
      review: { packages: ["@acme/review-core"], versioning: "fixed" },
      ai: { packages: ["@acme/ai-core"], versioning: "fixed" },
    },
    releases: {
      strategy: "group",
      groupTag: "v{version}",
    },
  });
  write("packages/ai-core/package.json", { name: "@acme/ai-core", version: "1.0.1" });
  git(root, "add", ".");
  git(root, "commit", "-qm", "Duplicate tag test");
  expect(() =>
    planTags(readProject(root), true, new Set(["@acme/review-core", "@acme/ai-core"])),
  ).toThrow("Duplicate release tag v1.0.1");

  // Guard against empty branch segment.
  expect(() => sanitizeBranchSegment(".")).toThrow("Cannot derive a Git branch name");
});

test("release-pr per-target mode attaches empty waivers to the first active target only", () => {
  const baseFiles = {
    "package.json": { private: true, workspaces: ["packages/*"] },
    "deltra.yaml": {
      releasePr: { mode: "per-target" },
      groups: {
        core: { packages: ["@acme/core"], versioning: "fixed" },
        extensions: { packages: ["@acme/ext"], versioning: "fixed" },
      },
    },
    "packages/core/package.json": { name: "@acme/core", version: "1.0.0" },
    "packages/ext/package.json": { name: "@acme/ext", version: "1.0.0" },
    ".deltra/test-docs-waiver.md": "---\n---\n\nUpdate docs only.\n",
  };

  // 1. Both groups active: first active target (core) consumes the waiver; extensions does not.
  const bothActive = project({
    ...baseFiles,
    ".deltra/core.md": '---\n"@acme/core": patch\n---\n\nFix core.\n',
    ".deltra/ext.md": '---\n"@acme/ext": minor\n---\n\nAdd ext.\n',
  });
  const bothRes = cli(bothActive.root, "release-pr", "--dry-run", "--json");
  expect(bothRes.status, bothRes.stderr).toBe(0);
  const bothData = JSON.parse(bothRes.stdout);
  expect(bothData.targets).toHaveLength(2);
  expect(bothData.targets[0].target).toEqual({ kind: "group", name: "core" });
  expect(bothData.targets[0].consumed).toEqual(["core.md", "test-docs-waiver.md"]);
  expect(bothData.targets[0].paths).toContain(".deltra/test-docs-waiver.md");
  expect(bothData.targets[0].paths).not.toContain(".deltra/released.json");
  expect(bothData.targets[0].body).toContain("`test-docs-waiver.md`");
  expect(bothData.targets[1].target).toEqual({ kind: "group", name: "extensions" });
  expect(bothData.targets[1].consumed).toEqual(["ext.md"]);
  expect(bothData.targets[1].paths).not.toContain(".deltra/test-docs-waiver.md");
  expect(bothData.targets[1].body).not.toContain("`test-docs-waiver.md`");

  // 2. Only the second group active: core is skipped and extensions receives the waiver.
  const secondOnly = project({
    ...baseFiles,
    ".deltra/ext.md": '---\n"@acme/ext": minor\n---\n\nAdd ext.\n',
  });
  const secondRes = cli(secondOnly.root, "release-pr", "--dry-run", "--json");
  expect(secondRes.status, secondRes.stderr).toBe(0);
  const secondData = JSON.parse(secondRes.stdout);
  expect(secondData.targets).toHaveLength(1);
  expect(secondData.targets[0].target).toEqual({ kind: "group", name: "extensions" });
  expect(secondData.targets[0].consumed).toEqual(["ext.md", "test-docs-waiver.md"]);
  expect(secondData.targets[0].paths).toContain(".deltra/test-docs-waiver.md");

  // 3. Only the empty waiver exists: no waiver-only target PR is opened.
  const waiverOnly = project(baseFiles);
  const waiverRes = cli(waiverOnly.root, "release-pr", "--dry-run", "--json");
  expect(waiverRes.status, waiverRes.stderr).toBe(0);
  expect(JSON.parse(waiverRes.stdout).targets).toEqual([]);
});
