import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { readProject } from "../src/ecosystems/javascript/readProject.js";
import { prepare } from "../src/execution/prepare.js";
import { versionFiles } from "../src/execution/versionFiles.js";

const start = performance.now();
const cli = spawnSync("node", [resolve("dist/cli.js"), "--version"]);
assert.equal(cli.status, 0, "Run bun run build first");
console.log("Node startup (ms)", Math.round(performance.now() - start));
for (const count of [100, 1000, 5000]) {
  const root = mkdtempSync(join(tmpdir(), "deltra-bench-"));
  try {
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({ private: true, workspaces: ["packages/*"] }),
    );
    mkdirSync(join(root, ".deltra"));
    writeFileSync(join(root, ".deltra/change.md"), "---\np0: major\n---\nAPI.");
    for (let i = 0; i < count; i++) {
      const dir = join(root, "packages", "p" + i);
      mkdirSync(dir, { recursive: true });
      writeFileSync(
        join(dir, "package.json"),
        JSON.stringify({
          name: "p" + i,
          version: "1.0.0",
          dependencies: i ? { ["p" + (i - 1)]: "1.0.0" } : {},
        }),
      );
    }
    const before = performance.now();
    assert.equal(readProject(root).packages.length, count);
    const discovered = performance.now();
    const prepared = prepare(root);
    assert.equal(prepared.plan.releases.length, count);
    const planned = performance.now();
    versionFiles(prepared, "2026-01-01", false).files.apply();
    const applied = performance.now();
    assert.equal(prepare(root).plan.releases.length, 0);
    console.log(
      JSON.stringify({
        packages: count,
        discoveryMs: Math.round(discovered - before),
        prepareMs: Math.round(planned - discovered),
        versionMs: Math.round(applied - discovered),
        rssMiB: Math.round(process.memoryUsage().rss / 1048576),
      }),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
