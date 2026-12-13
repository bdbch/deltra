import { packageManagerEnv } from "./packageManagerEnv.js";
import { spawnSync } from "cross-spawn";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname, posix } from "node:path";
import { tmpdir } from "node:os";
import type { Project } from "./readProject.js";
import type { FileSet } from "../../execution/fileSet.js";

export function updateLock(project: Project, files: FileSet) {
  const { lock, tool } = project;
  if (!lock) return;
  const dir = mkdtempSync(join(tmpdir(), "deltra-lock-"));
  try {
    const paths = new Set([
      lock,
      "package.json",
      "pnpm-workspace.yaml",
      ".npmrc",
      ".yarnrc.yml",
      ...project.packages.map((p) => posix.join(p.dir, "package.json")),
      ...project.ignoredDirs.map((d) => join(d, "package.json")),
    ]);
    for (const path of paths) {
      const data = files.get(path);
      if (!data) continue;
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), data, { mode: 0o600 });
    }
    const args = {
      npm: ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"],
      pnpm: ["install", "--lockfile-only", "--ignore-scripts", "--no-frozen-lockfile"],
      yarn: files.read(lock)?.toString().includes("yarn lockfile v1")
        ? ["install", "--ignore-scripts", "--non-interactive"]
        : ["install", "--mode=update-lockfile"],
      bun: ["install", "--lockfile-only", "--ignore-scripts"],
    };
    const result = spawnSync(tool, args[tool], {
      cwd: dir,
      env: {
        ...packageManagerEnv(),
        YARN_ENABLE_SCRIPTS: "false",
        YARN_ENABLE_IMMUTABLE_INSTALLS: "false",
      },
      timeout: 120000,
    });
    if (result.status !== 0)
      throw new Error(
        "Could not update " +
          lock +
          " with " +
          tool +
          ". Check the package manager and registry access. No files changed.",
      );
    files.set(lock, readFileSync(join(dir, lock)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
