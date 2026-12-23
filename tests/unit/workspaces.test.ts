import { expect, test } from "bun:test";
import { project } from "../project.js";
import { readProject } from "../../src/ecosystems/javascript/readProject.js";
test.each(["bun", "npm", "yarn", "pnpm"])("discover %s workspaces", (tool) => {
  const { root, write } = project({
    "package.json": {
      private: true,
      packageManager: tool + "@1.0.0",
      workspaces:
        tool === "pnpm"
          ? undefined
          : tool === "yarn"
            ? { packages: ["packages/*"] }
            : ["packages/*"],
    },
    "packages/core/package.json": { name: "@demo/core", private: true, version: "2.0.0" },
    "packages/test/package.json": { name: "test" },
    "deltra.yaml": {
      ignore: ["test"],
      groups: { libs: { packages: ["@demo/*"], prerelease: "beta" } },
    },
  });
  if (tool === "pnpm") write("pnpm-workspace.yaml", "packages: ['packages/*']");
  const result = readProject(root);
  expect(result.tool).toBe(tool);
  expect(result.packages).toMatchObject([{ name: "@demo/core", channel: "beta" }]);
});
test("group globs support exclusions and every managed package needs a group", () => {
  const { root, write } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    "packages/core/package.json": { name: "@demo/core", version: "1.0.0" },
    "packages/special/package.json": { name: "@demo/special", version: "1.0.0" },
    "packages/other/package.json": { name: "@demo/other", version: "1.0.0" },
    "deltra.yaml": {
      groups: {
        libs: { packages: ["@demo/*", "!@demo/special", "!@demo/other"] },
        special: { packages: ["@demo/special"] },
      },
    },
  });
  expect(() => readProject(root)).toThrow("Ungrouped package: @demo/other");

  write("deltra.yaml", {
    groups: {
      libs: { packages: ["@demo/*", "!@demo/special", "!@demo/other"] },
      special: { packages: ["@demo/special"] },
      other: { packages: ["@demo/other"] },
    },
  });
  const groups = Object.fromEntries(readProject(root).packages.map((p) => [p.name, p.group?.name]));
  expect(groups).toEqual({
    "@demo/core": "libs",
    "@demo/other": "other",
    "@demo/special": "special",
  });
});

test("rejects overlap and includes public root", () => {
  const { root, write } = project({
    "deltra.yaml": { groups: { default: { packages: ["lib"] } } },
    "package.json": { name: "lib", version: "1.0.0", workspaces: ["packages/*"] },
  });
  expect(readProject(root).packages).toHaveLength(1);
  write("deltra.yaml", { groups: { a: { packages: ["lib"] }, b: { packages: ["l*"] } } });
  expect(() => readProject(root)).toThrow("both a and b");
});
