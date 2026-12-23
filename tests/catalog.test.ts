import { test, expect } from "bun:test";
import { project } from "./project.js";
import { prepare } from "../src/execution/prepare.js";
import { versionFiles } from "../src/execution/versionFiles.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
test.each(["bun", "pnpm", "yarn"])(
  "update a shared %s catalog without replacing references",
  (tool) => {
    const catalogs = { catalog: { core: "^1.0.0" }, catalogs: { ui: { core: "~1.0.0" } } };
    const { root } = project({
      "package.json": {
        private: true,
        packageManager: tool + "@1.0.0",
        workspaces: { packages: ["packages/*"], ...(tool === "bun" ? catalogs : {}) },
      },
      ...(tool === "pnpm"
        ? { "pnpm-workspace.yaml": { packages: ["packages/*"], ...catalogs } }
        : tool === "yarn"
          ? { ".yarnrc.yml": catalogs }
          : {}),
      "packages/core/package.json": { name: "core", version: "1.0.0" },
      "packages/web/package.json": {
        name: "web",
        version: "1.0.0",
        dependencies: { core: "catalog:" },
        devDependencies: { core: "catalog:ui" },
      },
      "deltra.yaml": { groups: { default: { packages: ["**"] } } },
      ".deltra/api.md": "---\ncore: major\n---\nAPI.",
    });
    const p = prepare(root);
    expect(p.plan.releases).toHaveLength(2);
    versionFiles(p, "2026-01-01", false).files.apply();
    const web = prepare(root).project.packages.find((p) => p.name === "web")!;
    expect(web.data.dependencies?.core).toBe("^2.0.0");
    expect(web.data.devDependencies?.core).toBe("~2.0.0");
    expect(
      JSON.parse(readFileSync(join(root, "packages/web/package.json"), "utf8")).dependencies.core,
    ).toBe("catalog:");
  },
);
test("reject a shared catalog edit that would change a stable consumer behind its back", () => {
  const { root } = project({
    "package.json": { private: true },
    "pnpm-workspace.yaml": { packages: ["packages/*"], catalog: { core: "^1.0.0" } },
    "packages/core/package.json": { name: "core", version: "1.0.0" },
    "packages/beta/package.json": {
      name: "beta",
      version: "1.0.0",
      dependencies: { core: "catalog:" },
    },
    "packages/stable/package.json": {
      name: "stable",
      version: "1.0.0",
      dependencies: { core: "catalog:default" },
    },
    "deltra.yaml": {
      groups: {
        beta: { packages: ["core", "beta"], prerelease: "beta" },
        stable: { packages: ["stable"] },
      },
    },
    ".deltra/api.md": "---\ncore: minor\nstable: patch\n---\nAPI.",
  });
  expect(() => prepare(root)).toThrow("Conflicting ranges for core");
});
