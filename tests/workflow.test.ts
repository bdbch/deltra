import { test, expect } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { project } from "./project.js";
import { cli } from "./cli.js";
import { prepare } from "../src/execution/prepare.js";

test("a mixed workspace releases, repeats and finalizes without losing the stable range", () => {
  const config = {
    groups: {
      core: { packages: ["@demo/core", "@demo/react"], versioning: "fixed", prerelease: "alpha" },
      ui: { packages: ["@demo/ui"], versioning: "fixed", prerelease: "beta" },
    },
  };
  const { root, write } = project({
    "package.json": { name: "root", private: true, workspaces: ["packages/*"] },
    "packages/core/package.json": { name: "@demo/core", version: "2.5.0" },
    "packages/react/package.json": {
      name: "@demo/react",
      version: "2.5.0",
      dependencies: { "@demo/core": "workspace:^" },
    },
    "packages/extension/package.json": {
      name: "@demo/extension",
      version: "1.0.0",
      dependencies: { "@demo/core": "^2.5.0" },
    },
    "packages/ui/package.json": {
      name: "@demo/ui",
      version: "1.0.0",
      dependencies: { "@demo/core": "workspace:*" },
    },
    "deltra.yaml": {
      groups: {
        ...config.groups,
        extensions: { packages: ["@demo/extension"] },
      },
    },
  });
  const run = (...args: string[]) => {
    const result = cli(root, ...args, "--json");
    expect(result.status, result.stdout + result.stderr).toBe(0);
    return JSON.parse(result.stdout);
  };
  run("init");
  run(
    "add",
    "--package",
    "@demo/core",
    "--bump",
    "major",
    "--summary",
    "Remove a deprecated command.",
  );
  run("add", "--package", "@demo/extension", "--bump", "minor", "--summary", "Add a shortcut.");
  run("check");
  const files = () =>
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => readFileSync(join(f.parentPath, f.name), "utf8"));
  const before = files();
  const status = run("status");
  expect(status.releases.map((r: { newVersion: string }) => r.newVersion)).toEqual([
    "3.0.0-alpha.0",
    "1.1.0",
    "3.0.0-alpha.0",
    "1.0.1-beta.0",
  ]);
  expect(run("version", "--dry-run").releases).toEqual(status.releases);
  expect(run("release-pr", "--dry-run").releases).toEqual(status.releases);
  expect(files()).toEqual(before);
  expect(run("version").releases).toEqual(status.releases);
  expect(run("version").paths).toEqual([]);
  expect(prepare(root).project.packages[1]?.data.dependencies).toEqual({ "@demo/core": "^2.5.0" });
  write("deltra.yaml", {
    groups: {
      core: { ...config.groups.core, prerelease: null },
      ui: { ...config.groups.ui, prerelease: null },
      extensions: { packages: ["@demo/extension"] },
    },
  });
  run("version");
  expect(prepare(root).project.packages[1]?.data.dependencies).toEqual({ "@demo/core": "^3.0.0" });
  expect(run("status").releases).toEqual([]);
});

test("a restored prerelease note cannot advance the counter a second time", () => {
  const note = "---\nexample: minor\n---\nAdd search.\n";
  const { root, write } = project({
    "package.json": { name: "example", version: "1.0.0" },
    "deltra.yaml": { prerelease: "alpha", groups: { default: { packages: ["example"] } } },
    ".deltra/search.md": note,
  });
  expect(cli(root, "version").status).toBe(0);
  write(".deltra/search.md", note);
  const retry = cli(root, "version", "--json");
  expect(retry.status).toBe(1);
  expect(JSON.parse(retry.stdout).error).toContain("search.md was already released");
  expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version).toBe(
    "1.1.0-alpha.0",
  );
});
test("version does not create released.json and removes legacy released.json on release", () => {
  const { root, write } = project({
    "deltra.yaml": { groups: { default: { packages: ["example"] } } },
    ".deltra/n.md": "---\nexample: patch\n---\nFix.\n",
  });
  expect(cli(root, "version").status).toBe(0);
  expect(existsSync(join(root, ".deltra/released.json"))).toBe(false);

  // Legacy released.json alone does not trigger an empty release.
  write(".deltra/released.json", ["n.md"]);
  const idle = cli(root, "version", "--json");
  expect(idle.status).toBe(0);
  expect(JSON.parse(idle.stdout).paths).toEqual([]);
  expect(existsSync(join(root, ".deltra/released.json"))).toBe(true);

  // On the next actual release, legacy released.json is automatically removed.
  write(".deltra/next.md", "---\nexample: patch\n---\nAnother fix.\n");
  const next = cli(root, "version", "--json");
  expect(next.status).toBe(0);
  expect(JSON.parse(next.stdout).paths).toContain(".deltra/released.json");
  expect(existsSync(join(root, ".deltra/released.json"))).toBe(false);
});
