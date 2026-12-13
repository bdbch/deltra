import { test, expect } from "bun:test";
import { readFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parse } from "yaml";
import { project } from "./project.js";

test("the action previews by default and passes branch inputs as arguments", () => {
  const { root } = project({ "node_modules/.bin/deltra": "#!/bin/sh\nprintf '%s\\n' \"$@\"\n" });
  chmodSync(join(root, "node_modules/.bin/deltra"), 0o755);
  const action = parse(readFileSync("action.yml", "utf8"));
  const run = (command: string, overrides: Record<string, string> = {}) =>
    spawnSync("bash", ["-c", action.runs.steps[0].run], {
      cwd: root,
      env: {
        COMMAND: command,
        DRY_RUN: action.inputs["dry-run"].default,
        CONCURRENCY: "2",
        BRANCH: "release/test",
        BASE: "main",
        ...overrides,
      },
      encoding: "utf8",
    });
  expect(run("release-pr").stdout.trim().split("\n")).toEqual([
    "release-pr",
    "--dry-run",
    "--base",
    "main",
    "--branch",
    "release/test",
  ]);
  expect(run("release-pr", { BRANCH: "", MODE: "per-target" }).stdout.trim().split("\n")).toEqual([
    "release-pr",
    "--dry-run",
    "--base",
    "main",
    "--mode",
    "per-target",
  ]);
  expect(run("release-pr", { BRANCH: "", GROUP: "review" }).stdout.trim().split("\n")).toEqual([
    "release-pr",
    "--dry-run",
    "--base",
    "main",
    "--group",
    "review",
  ]);
  expect(run("publish").stdout).toContain("--dry-run");
  expect(
    run("publish", { DRY_RUN: "false", GITHUB_RELEASES: "true" }).stdout.trim().split("\n"),
  ).toEqual(["publish", "--concurrency", "2", "--github"]);
  expect(run("unknown").status).toBe(1);
});
