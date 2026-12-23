import { test, expect } from "bun:test";
import { project } from "./project.js";
import { git } from "../src/git/git.js";
import { releaseBranch } from "../src/git/releaseBranch.js";
import { versionFiles } from "../src/execution/versionFiles.js";
import { prepare } from "../src/execution/prepare.js";
import { planTags } from "../src/git/planTags.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";
import { cli } from "./cli.js";

test("release PRs reuse the same commit, leave local files alone and reconcile tags", () => {
  const { root } = project({
    "deltra.yaml": { groups: { default: { packages: ["example"] } } },
    ".deltra/a.md": "---\nexample: minor\n---\nFeature.",
  });
  const remote = project().root + "/remote.git";
  git(root, "init", "--bare", remote);
  git(root, "init", "-b", "main");
  git(root, "config", "user.name", "Test");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "commit.gpgsign", "false");
  git(root, "add", ".");
  git(root, "commit", "-qm", "Initial");
  git(root, "remote", "add", "origin", remote);
  git(root, "push", "origin", "main");
  const before = git(root, "show-ref");
  expect(cli(root, "release-pr", "--dry-run").status).toBe(0);
  expect(git(root, "show-ref")).toBe(before);
  const { files } = versionFiles(prepare(root), "2026-01-01", false);
  const push = () => releaseBranch(root, "main", "deltra/release", files);
  push();
  const first = git(root, "ls-remote", "origin", "refs/heads/deltra/release");
  expect(first).toContain("refs/heads/deltra/release");
  push();
  expect(git(root, "ls-remote", "origin", "refs/heads/deltra/release")).toBe(first);
  expect(git(root, "status", "--porcelain")).toBe("");
  expect(git(root, "show", first.split("\t")[0] + ":package.json")).toContain("1.1.0");
  const p = readProject(root);
  const plan = planTags(p, true);
  expect(plan.tags).toEqual(["v1.0.0"]);
  git(root, "push", "origin", plan.sha + ":refs/tags/v1.0.0");
  expect(planTags(p, true)).toEqual({ ...plan, tags: [] });
  git(root, "push", "origin", "HEAD:refs/heads/manual");
  expect(() => releaseBranch(root, "main", "manual", files)).toThrow("overwrite");
});
