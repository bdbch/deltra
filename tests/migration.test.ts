import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { project } from "./project.js";
import { cli } from "./cli.js";
import { prepare } from "../src/execution/prepare.js";

test.each(["changeset", "bumpy"])("import %s once without modifying source or history", (tool) => {
  const dir = "." + tool;
  const source = "---\nexample: minor\n---\nFeature.";
  const { root } = project({
    [dir + "/a.md"]: source,
    [dir + "/README.md"]: "Source",
    [dir + (tool === "changeset" ? "/config.json" : "/_config.json")]: {
      fixed: [["example"]],
      other: true,
      changedFilePatterns: ["src/**"],
    },
    "CHANGELOG.md": "Old",
  });
  const preview = cli(root, "migrate", "--dry-run");
  expect(preview.stderr).toContain("other");
  expect(existsSync(join(root, "deltra.yaml"))).toBe(false);
  expect(cli(root, "migrate").status).toBe(0);
  expect(readFileSync(join(root, dir, "a.md"), "utf8")).toBe(source);
  expect(readFileSync(join(root, "CHANGELOG.md"), "utf8")).toBe("Old");
  expect(prepare(root).project.config.changedFilePatterns).toEqual(["src/**"]);
  expect(prepare(root).plan.releases[0]?.newVersion).toBe("1.1.0");
  expect(cli(root, "version").status).toBe(0);
  expect(cli(root, "migrate").status).toBe(0);
  expect(prepare(root).plan.releases).toEqual([]);
});
test("ambiguous sources and unsupported state fail without partial conversion", () => {
  const { root } = project({ ".changeset/pre.json": {}, ".bumpy/_config.json": {} });
  expect(cli(root, "migrate").stderr).toContain("--from");
  expect(cli(root, "migrate", "--from", "changesets").stderr).toContain("pre.json");
  expect(existsSync(join(root, "deltra.yaml"))).toBe(false);
});

test.each([{ skipNpmPublish: true }, { publishCommand: "custom" }])(
  "stop before importing a Bumpy package with a different publish target",
  (bumpy) => {
    const { root } = project({
      "package.json": { name: "example", version: "1.0.0", bumpy },
      ".bumpy/_config.json": {},
    });
    for (const flags of [[], ["--dry-run"]]) {
      const result = cli(root, "migrate", ...flags);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("example");
      expect(existsSync(join(root, "deltra.yaml"))).toBe(false);
    }
  },
);
test("exclude Bumpy publish overrides without excluding versioning", () => {
  const { root, write } = project({
    ".bumpy/_config.json": { packages: { "ex*": { skipNpmPublish: true } } },
    ".bumpy/n.md": "---\nexample: patch\n---\nFix.",
  });
  expect(cli(root, "migrate").stderr).toContain("publish.exclude");
  write("deltra.yaml", {
    publish: { exclude: ["example"] },
    groups: { default: { packages: ["example"] } },
  });
  expect(cli(root, "migrate").status).toBe(0);
  expect(prepare(root).plan.releases).toHaveLength(1);
  expect(JSON.parse(cli(root, "publish", "--dry-run", "--json").stdout).packages).toEqual([]);
});
test("respect Bumpy scope wildcards, exact overrides and manifest precedence", () => {
  const { root, write } = project({
    "package.json": { name: "@demo/web", version: "1.0.0" },
    ".bumpy/_config.json": { packages: { "**web": { skipNpmPublish: true } } },
  });
  const preview = () => cli(root, "migrate", "--dry-run");
  expect(preview().stderr).toContain("publish.exclude");
  write(".bumpy/_config.json", {
    packages: { "**web": { skipNpmPublish: true }, "@demo/web": { skipNpmPublish: false } },
  });
  expect(preview().status).toBe(0);
  write("package.json", { name: "@demo/web", version: "1.0.0", bumpy: { skipNpmPublish: true } });
  expect(preview().status).toBe(1);
});
test("assign ignored packages no group and keep excluded fixed members separate", () => {
  const { root } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    "packages/core/package.json": { name: "@demo/core", version: "1.0.0" },
    "packages/api/package.json": { name: "@demo/api", version: "1.0.0" },
    "packages/docs/package.json": { name: "@demo/docs", version: "1.0.0" },
    ".changeset/config.json": {
      ignore: ["@demo/docs"],
      fixed: [["@demo/*", "!@demo/api"]],
    },
    ".changeset/a.md": "---\n'@demo/core': minor\n---\nAPI.",
  });
  expect(cli(root, "migrate").status).toBe(0);
  const prepared = prepare(root).project;
  expect(prepared.packages.map((p) => [p.name, p.group?.name])).toEqual([
    ["@demo/api", "independent-1"],
    ["@demo/core", "fixed-1"],
  ]);
  expect(prepared.config.groups).toMatchObject([
    { name: "fixed-1", packages: ["@demo/*", "!@demo/api"] },
    { name: "independent-1", packages: ["@demo/api"] },
  ]);
  expect(prepared.ignoredDirs).toEqual(["packages/docs"]);
});

test("keep Changesets exclusions within a fixed group", () => {
  const { root } = project({
    "package.json": { private: true, workspaces: ["*"] },
    "core/package.json": { name: "@demo/core", version: "1.0.0" },
    "api/package.json": { name: "@demo/api", version: "1.0.0" },
    ".changeset/config.json": { fixed: [["@demo/*", "!@demo/api", "!@demo/legacy"]] },
    ".changeset/a.md": "---\n'@demo/core': minor\n---\nAPI.",
  });
  expect(cli(root, "migrate").status).toBe(0);
  expect(prepare(root).plan.releases.map((r) => r.name)).toEqual(["@demo/core"]);
});
