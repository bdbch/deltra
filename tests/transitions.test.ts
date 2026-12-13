import { test, expect } from "bun:test";
import { project } from "./project.js";
import { prepare } from "../src/execution/prepare.js";
import { cli } from "./cli.js";

function alpha(range: string, section = "dependencies") {
  const p = project({
    "package.json": { private: true, workspaces: ["packages/*"], packageManager: "pnpm@10.0.0" },
    "packages/core/package.json": { name: "core", version: "1.0.0" },
    "packages/web/package.json": { name: "web", version: "1.0.0", [section]: { core: range } },
    "deltra.yaml": { groups: { core: { packages: ["core"], prerelease: "alpha" } } },
    ".deltra/api.md": "---\ncore: major\n---\nAPI.",
  });
  expect(cli(p.root, "version").status).toBe(0);
  return p;
}

test.each([
  ["peerDependencies", "^1.0.0", "2.0.0"],
  ["dependencies", "workspace:^", "1.0.1"],
  ["dependencies", "workspace:~", "1.0.1"],
] as const)("finalize %s %s using the stable baseline", (section, range, expected) => {
  const { root, write } = alpha(range, section);
  write("deltra.yaml", {});
  expect(prepare(root).plan.releases.map((r) => r.newVersion)).toEqual(["2.0.0", expected]);
});
