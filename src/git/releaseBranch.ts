import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { FileSet } from "../execution/fileSet.js";
import { git } from "./git.js";

/** Build the release commit in a separate index. Never replace a contributor's branch. */
export function releaseBranch(
  root: string,
  base: string,
  branch: string,
  files: FileSet,
  message = "Version packages",
  remote = "origin",
) {
  const run = (...args: [string, ...string[]]) => git(root, ...args).trim();
  for (const name of [base, branch]) run("check-ref-format", "--branch", name);
  if (base === branch) throw new Error("Choose a release branch different from the base.");
  if (run("status", "--porcelain") || run("rev-parse", "--show-prefix"))
    throw new Error("Run release-pr from a clean repository root.");
  const sha = run("rev-parse", "HEAD");
  const ref = "refs/heads/" + branch;
  const refs = run("ls-remote", "--heads", remote, "refs/heads/" + base, ref)
    .split("\n")
    .map((line) => line.split("\t"));
  if (!refs.some(([id, key]) => key === "refs/heads/" + base && id === sha))
    throw new Error("HEAD must match " + remote + "/" + base + ".");
  const previous = refs.find(([, key]) => key === ref)?.[0];
  const marker = "Deltra-Release: " + base;
  if (previous) {
    run("fetch", "--no-tags", "--no-write-fetch-head", remote, ref);
    if (!run("show", "-s", "--format=%B", previous).endsWith("\n\n" + marker))
      throw new Error("Refusing to overwrite " + branch + ". Choose another --branch.");
  }
  files.verifyInputs();
  const dir = mkdtempSync(join(tmpdir(), "deltra-index-"));
  try {
    const index = join(dir, "index");
    git(root, { index }, "read-tree", sha);
    for (const path of files.paths) {
      const data = files.get(path);
      if (data === null) git(root, { index }, "update-index", "--force-remove", "--", path);
      else {
        const id = git(root, { index, data }, "hash-object", "-w", "--stdin").trim();
        git(root, { index }, "update-index", "--add", "--cacheinfo", "100644", id, path);
      }
    }
    const tree = git(root, { index }, "write-tree").trim();
    if (previous && run("show", "-s", "--format=%T %P", previous) === tree + " " + sha) return;
    const id = run("commit-tree", tree, "-p", sha, "-m", message, "-m", marker);
    run("push", "--force-with-lease=" + ref + ":" + (previous ?? ""), remote, id + ":" + ref);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
