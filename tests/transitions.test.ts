import { test, expect } from "bun:test";
import { project } from "./project.js";
import { prepare } from "../src/execution/prepare.js";
import { cli } from "./cli.js";

function alpha(range: string, section = "dependencies") {
  const p = project({
    "package.json": { private: true, workspaces: ["packages/*"], packageManager: "pnpm@10.0.0" },
    "packages/core/package.json": { name: "core", version: "1.0.0" },
    "packages/web/package.json": { name: "web", version: "1.0.0", [section]: { core: range } },
    "deltra.yaml": {
      groups: { core: { packages: ["core"], prerelease: "alpha" }, web: { packages: ["web"] } },
    },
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
  write("deltra.yaml", {
    groups: { core: { packages: ["core"] }, web: { packages: ["web"] } },
  });
  expect(prepare(root).plan.releases.map((r) => r.newVersion)).toEqual(["2.0.0", expected]);
});
test("reject stable releases that would pin an unchanged prerelease", () => {
  const { root, write } = alpha("workspace:^");
  write(".deltra/web.md", "---\nweb: patch\n---\nFix.");
  for (const cmd of ["check", "status", "version", "release-pr"]) {
    const result = cli(root, cmd, ...(cmd === "release-pr" ? ["--dry-run"] : []));
    expect(result.stderr).toContain("web would publish a prerelease dependency on core");
    expect(result.stderr).toContain("workspace:^ resolves to 2.0.0-alpha.0");
    expect(result.status).toBe(1);
  }
});
test("adopt an existing channel counter before switching channels", () => {
  const { root, write } = project({
    "package.json": { name: "example", version: "3.0.0-alpha.53" },
    "deltra.yaml": { prerelease: "beta", groups: { default: { packages: ["example"] } } },
  });
  expect(cli(root, "version").status).toBe(0);
  write("deltra.yaml", {
    prerelease: "alpha",
    groups: { default: { packages: ["example"] } },
  });
  expect(prepare(root).plan.releases[0]?.newVersion).toBe("3.0.0-alpha.54");
});
