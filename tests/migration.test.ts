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
    },
    "CHANGELOG.md": "Old",
  });
  const preview = cli(root, "migrate", "--dry-run");
  expect(preview.stderr).toContain("other");
  expect(existsSync(join(root, "deltra.yaml"))).toBe(false);
  expect(cli(root, "migrate").status).toBe(0);
  expect(readFileSync(join(root, dir, "a.md"), "utf8")).toBe(source);
  expect(readFileSync(join(root, "CHANGELOG.md"), "utf8")).toBe("Old");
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
