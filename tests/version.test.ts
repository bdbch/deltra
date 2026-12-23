import { test, expect } from "bun:test";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { cli } from "./cli.js";
import { project } from "./project.js";
import { prepare } from "../src/execution/prepare.js";
import { versionFiles } from "../src/execution/versionFiles.js";

const major = "---\nexample: major\n---\nRemove old API.";
const exampleGroup = { groups: { default: { packages: ["example"] } } };
test("preview, enter, fix, switch, return and finalize without new changes", () => {
  const { root, write } = project({
    "deltra.yaml": { ...exampleGroup, prerelease: "alpha" },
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
  write("deltra.yaml", { ...exampleGroup, prerelease: "beta" });
  apply("2.0.0-beta.0");
  write("deltra.yaml", { ...exampleGroup, prerelease: "alpha" });
  apply("2.0.0-alpha.2");
  write("deltra.yaml", { ...exampleGroup });
  apply("2.0.0");
  expect(existsSync(join(root, ".deltra/prerelease.json"))).toBe(false);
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
    "deltra.yaml": { ...exampleGroup },
    ".deltra/change.md": major,
  });
  const stage = () => versionFiles(prepare(root), "2026-01-01", false).files;
  const files = stage();
  write(".deltra/change.md", major + " More.");
  expect(() => files.apply()).toThrow("changed");
  expect(prepare(root).project.packages[0]?.version).toBe("1.0.0");
  stage().apply();
  write(".deltra/second.md", major);
  stage().apply();
  const log = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  expect(log.match(/## 2026-01-01/g)).toHaveLength(1);
  expect(log).toContain("### example 3.0.0");
  expect(log).toEndWith("Old.\n");
});
test("a real npm lockfile follows the manifest", () => {
  const { root } = project({
    "deltra.yaml": { ...exampleGroup },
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
test("reject stale or inconsistent state before changing files", () => {
  const { root, write } = project({
    "deltra.yaml": { ...exampleGroup, prerelease: "alpha" },
    ".deltra/a.md": major,
  });
  const stage = versionFiles(prepare(root), "2026-01-01", false);
  stage.files.apply();
  const state = JSON.parse(readFileSync(join(root, ".deltra/prerelease.json"), "utf8"));
  state.packages.example.counters.alpha = 50;
  write(".deltra/prerelease.json", state);
  expect(cli(root, "check").stderr).toContain(".deltra/prerelease.json");
  expect(cli(root, "version").status).toBe(1);
});
test("migrates legacy .deltra/state.json to .deltra/prerelease.json and rejects duplicates", () => {
  const legacyState = {
    schemaVersion: 1,
    packages: {
      example: {
        version: "1.1.0-alpha.0",
        baseline: "1.0.0",
        target: "1.1.0",
        channel: "alpha",
        counters: { alpha: 0 },
        entries: [{ id: "init.md", summary: "Initial alpha.", type: "minor" }],
      },
    },
  };
  const { root, write } = project({
    "package.json": { name: "example", version: "1.1.0-alpha.0" },
    "deltra.yaml": { ...exampleGroup, prerelease: "alpha" },
    ".deltra/state.json": legacyState,
    ".deltra/fix.md": "---\nexample: patch\n---\nFix bug.\n",
  });
  const res = cli(root, "version", "--json");
  expect(res.status, res.stderr).toBe(0);
  expect(existsSync(join(root, ".deltra/state.json"))).toBe(false);
  expect(existsSync(join(root, ".deltra/prerelease.json"))).toBe(true);
  expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version).toBe(
    "1.1.0-alpha.1",
  );

  // Having both files present fails clearly.
  write(".deltra/state.json", legacyState);
  expect(cli(root, "check").stderr).toContain("Found both .deltra/prerelease.json");
});
test("existing alpha can finalize without a state file or pending changes", () => {
  const { root } = project({
    "deltra.yaml": { ...exampleGroup },
    "package.json": { name: "example", version: "3.0.0-alpha.53" },
  });
  expect(prepare(root).plan.releases[0]?.newVersion).toBe("3.0.0");
});
test("a stronger request changes the target and resets its counter", () => {
  const { root, write } = project({
    "deltra.yaml": { ...exampleGroup, prerelease: "alpha" },
    ".deltra/a.md": "---\nexample: patch\n---\nFix.",
  });
  versionFiles(prepare(root), "2026-01-01", false).files.apply();
  write(".deltra/b.md", major);
  expect(prepare(root).plan.releases[0]?.newVersion).toBe("2.0.0-alpha.0");
});
test("configuration changes invalidate an already staged release", () => {
  const { root, write } = project({
    "deltra.yaml": { ...exampleGroup },
    ".deltra/a.md": major,
  });
  const { files } = versionFiles(prepare(root), "2026-01-01", false);
  write("deltra.yaml", { ...exampleGroup, prerelease: "alpha" });
  expect(() => files.apply()).toThrow("deltra.yaml");
  expect(prepare(root).plan.releases[0]?.newVersion).toBe("2.0.0-alpha.0");
});
test("a failed lockfile update preserves the manifest and intent", () => {
  const { root } = project({
    "deltra.yaml": { ...exampleGroup },
    "package-lock.json": "{}",
    "package.json": {
      name: "example",
      version: "1.0.0",
      dependencies: { invalid: "no-such-protocol:invalid" },
    },
    ".deltra/a.md": major,
  });
  const result = cli(root, "version");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("package-lock.json");
  expect(readFileSync(join(root, ".deltra/a.md"), "utf8")).toBe(major);
  expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version).toBe("1.0.0");
  expect(existsSync(join(root, "CHANGELOG.md"))).toBe(false);
});
