import { test, expect } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { project } from "./project.js";
import { cli } from "./cli.js";
import { publish } from "../src/publish/publish.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";

test("version only snapshot packages and preserve notes and changelogs", async () => {
  const { root } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    "packages/core/package.json": { name: "core", version: "1.0.0" },
    "packages/web/package.json": {
      name: "web",
      version: "1.0.0",
      dependencies: { core: "^1.0.0" },
    },
    "packages/other/package.json": { name: "other", version: "1.0.0" },
    "deltra.yaml": { groups: { default: { packages: ["**"] } } },
    ".deltra/api.md": "---\ncore: minor\n---\nAPI.",
    "CHANGELOG.md": "Old",
  });
  const run = (...flags: string[]) =>
    cli(root, "version", "--snapshot", "pr-42-abc", "--json", ...flags);
  const preview = JSON.parse(run("--dry-run").stdout);
  expect(preview.consumed).toEqual([]);
  expect(readProject(root).packages[0]?.version).toBe("1.0.0");
  expect(JSON.parse(run().stdout).releases).toEqual(preview.releases);
  expect(readdirSync(join(root, ".deltra"))).toEqual(["api.md"]);
  expect(readFileSync(join(root, "CHANGELOG.md"), "utf8")).toBe("Old");
  const p = readProject(root);
  expect(p.packages[0]?.version).toBe("1.1.0-snapshot.pr-42-abc.0");
  expect(p.packages[2]?.data.dependencies?.core).toBe("^1.1.0-snapshot.pr-42-abc.0");
  const result = await publish(
    p,
    {
      inspect: async () => ({ versions: [], tags: {}, registry: "local" }),
      write: async () => {
        throw Error("write");
      },
    },
    true,
    2,
  );
  expect(result.map((r) => [r.name, r.tag])).toEqual([
    ["core", "snapshot"],
    ["web", "snapshot"],
  ]);
  expect(cli(root, "version").stderr).toContain("fresh checkout");
  expect(run().status).toBe(1);
});
test("an empty snapshot never falls through to a stable publish", () => {
  const { root, write } = project({
    "deltra.yaml": { groups: { default: { packages: ["example"] } } },
  });
  expect(cli(root, "version", "--snapshot", "pr-42").stderr).toContain("No publishable changes");
  expect(cli(root, "publish", "--snapshot", "pr-42", "--dry-run").stderr).toContain(
    "No publishable snapshot",
  );
  for (const prerelease of ["snapshot", "snapshot.foo"]) {
    write("deltra.yaml", {
      prerelease,
      groups: { default: { packages: ["example"] } },
    });
    expect(cli(root, "check").stderr).toContain("reserved");
  }
});
test("custom channels ending in snapshot keep their own lifecycle", async () => {
  const { root } = project({
    "package.json": { name: "example", version: "1.0.0-dev-snapshot.pr-42.0" },
    "deltra.yaml": {
      prerelease: "dev-snapshot.pr-42",
      groups: { default: { packages: ["example"] } },
    },
  });
  expect(cli(root, "status").status).toBe(0);
  expect(cli(root, "publish", "--snapshot", "pr-42", "--dry-run").stderr).toContain(
    "No publishable snapshot",
  );
  const result = await publish(
    readProject(root),
    {
      inspect: async () => ({ versions: [], tags: {}, registry: "local" }),
      write: async () => {
        throw Error("write");
      },
    },
    true,
    1,
  );
  expect(result[0]?.tag).toBe("dev-snapshot.pr-42");
});
