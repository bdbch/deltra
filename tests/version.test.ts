import { test, expect } from "bun:test";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { cli } from "./cli.js";
import { project } from "./project.js";
import { prepare } from "../src/execution/prepare.js";
import { versionFiles } from "../src/execution/versionFiles.js";

const major = "---\nexample: major\n---\nRemove old API.";
test("preview, enter, fix, switch, return and finalize without new changes", () => {
  const { root, write } = project({
    "deltra.yaml": "prerelease: alpha",
    ".deltra/change.md": major,
  });
  const before = () =>
    readdirSync(root, { recursive: true }).map((path) => [
      path,
      path === ".deltra" ? "" : readFileSync(join(root, String(path)), "utf8"),
    ]);
  const initial = before();
  const status = JSON.parse(cli(root, "status", "--json").stdout);
  expect(JSON.parse(cli(root, "version", "--dry-run", "--json").stdout).releases).toEqual(
    status.releases,
  );
  expect(before()).toEqual(initial);
  function apply(expected: string) {
    const result = cli(root, "version", "--json");
    expect(result.status, result.stderr + result.stdout).toBe(0);
    expect(JSON.parse(result.stdout).releases[0].newVersion).toBe(expected);
    expect(prepare(root).plan.releases).toEqual([]);
  }
  apply("2.0.0-alpha.0");
  write(".deltra/fix.md", "---\nexample: patch\n---\nFix rendering.");
  apply("2.0.0-alpha.1");
  write("deltra.yaml", "prerelease: beta");
  apply("2.0.0-beta.0");
  write("deltra.yaml", "prerelease: alpha");
  apply("2.0.0-alpha.2");
  write("deltra.yaml", "{}");
  apply("2.0.0");
  expect(existsSync(join(root, ".deltra/state.json"))).toBe(false);
  const history = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  expect(history).toStartWith("# Changelog\n\n## 2.0.0\n\n- Remove old API.\n- Fix rendering.");
  const final = before();
  expect(cli(root, "version").status).toBe(0);
  expect(before()).toEqual(final);
});
test("one root heading per day, stale snapshot detection and preservation of history", () => {
  const { root, write } = project({
    "package.json": { name: "example", version: "1.0.0", workspaces: ["packages/*"] },
    "CHANGELOG.md": "# Changelog\n\n## Previous\n\nOld.\n",
    ".deltra/change.md": major,
  });
  const stage = () => versionFiles(prepare(root), "2026-01-01", false).files;
  const files = stage();
  write(".deltra/change.md", major + " More.");
  expect(() => files.apply()).toThrow("changed");
  expect(prepare(root).project.packages[0]?.version).toBe("1.0.0");
  stage().apply();
  write(".deltra/change.md", major);
  stage().apply();
  const log = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  expect(log.match(/## 2026-01-01/g)).toHaveLength(1);
  expect(log).toContain("### example 3.0.0");
  expect(log).toEndWith("Old.\n");
});
test("a real npm lockfile follows the manifest", () => {
  const { root } = project({
    "package-lock.json": {
      name: "example",
      version: "1.0.0",
      lockfileVersion: 3,
      packages: { "": { name: "example", version: "1.0.0" } },
    },
    ".deltra/change.md": major,
  });
  const result = cli(root, "version");
  expect(result.status, result.stderr).toBe(0);
  expect(
    JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8")).packages[""].version,
  ).toBe("2.0.0");
});
