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
test("rejects overlap and includes public root", () => {
  const { root, write } = project({
    "package.json": { name: "lib", version: "1.0.0", workspaces: ["packages/*"] },
  });
  expect(readProject(root).packages).toHaveLength(1);
  write("deltra.yaml", { groups: { a: { packages: ["lib"] }, b: { packages: ["l*"] } } });
  expect(() => readProject(root)).toThrow("both a and b");
});
