import { test, expect } from "bun:test";
import { cpSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { project } from "./project.js";
import { cli } from "./cli.js";
import { prepare } from "../src/execution/prepare.js";

test.each([
  ["single-package", ["1.0.1"]],
  ["monorepo", ["2.0.0", "1.0.1", "1.0.1", "2.0.0"]],
  ["mixed-channels", ["2.0.0-alpha.0", "1.0.1", "1.1.0-beta.0", "2.0.0-alpha.0"]],
  ["changesets-migration", ["1.1.0"]],
  ["bumpy-migration", ["1.1.0"]],
] as const)("run the %s example in a disposable copy", (name, versions) => {
  const { root } = project();
  cpSync("examples/" + name, root, { recursive: true });
  if (name.endsWith("migration")) expect(cli(root, "migrate").status).toBe(0);
  expect(cli(root, "check").status).toBe(0);
  expect(prepare(root).plan.releases.map((r) => r.newVersion)).toEqual([...versions]);
  expect(cli(root, "version").status).toBe(0);
  expect(prepare(root).plan.releases).toEqual([]);
});
test("the PR workflow needs no upload credentials", () => {
  const workflow = parse(readFileSync("examples/github-actions/check.yml", "utf8"));
  expect(workflow.permissions).toEqual({ contents: "read" });
  expect(workflow.jobs.check.steps.at(-1).run).toContain("check --since");
});
