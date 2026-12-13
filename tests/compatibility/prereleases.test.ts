import { assembleReleasePlan } from "@changesets/assemble-release-plan";
import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { config, workspace } from "./changesets.js";

const major = {
  id: "api",
  summary: "Remove an API.",
  releases: [{ name: "core", type: "major" as const }],
};
const fix = {
  id: "fix",
  summary: "Fix parsing.",
  releases: [{ name: "core", type: "patch" as const }],
};
const shipped = { ...major, id: "pre/api" };
const alpha = { mode: "pre", tag: "alpha" } as const;

const cases = [
  {
    name: "enters alpha",
    version: "2.5.0",
    changes: [major],
    state: alpha,
    expected: ["3.0.0-alpha.0"],
  },
  {
    name: "skips shipped changes",
    version: "3.0.0-alpha.0",
    changes: [shipped],
    state: alpha,
    expected: [],
  },
  {
    name: "increments alpha for a fix",
    version: "3.0.0-alpha.0",
    changes: [shipped, fix],
    state: alpha,
    expected: ["3.0.0-alpha.1"],
  },
  {
    name: "continues the counter when the planner receives a different tag",
    version: "3.0.0-alpha.1",
    changes: [fix],
    state: { mode: "pre", tag: "beta" } as const,
    expected: ["3.0.0-beta.2"],
  },
  {
    name: "finalizes alpha without a new changeset",
    version: "3.0.0-alpha.53",
    changes: [],
    state: { mode: "exit", tag: "alpha" } as const,
    expected: ["3.0.0"],
  },
];

test.each(cases)("Changesets $name", (fixture) => {
  const packages = workspace([
    { dir: "/repo/packages/core", packageJson: { name: "core", version: fixture.version } },
  ]);
  const plan = assembleReleasePlan(fixture.changes, packages, config, fixture.state);
  expect(plan.releases.map((release) => release.newVersion)).toEqual(fixture.expected);
});

test("Bumpy counts published tags separately for each channel and target", () => {
  const cli = fileURLToPath(new URL("./cli.mjs", import.meta.resolve("@varlock/bumpy")));
  const cwd = mkdtempSync(join(tmpdir(), "deltra-bumpy-"));
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith("GIT_")) delete env[key];
  }
  const options = { cwd, env, encoding: "utf8" } as const;

  try {
    execFileSync("git", ["init", "--quiet"], options);
    const manifest = { name: "core", version: "2.5.0", bumpy: { skipNpmPublish: true } };
    writeFileSync(join(cwd, "package.json"), JSON.stringify(manifest));
    mkdirSync(join(cwd, ".bumpy"));
    const channels = { alpha: { branch: "alpha" }, beta: { branch: "beta" } };
    writeFileSync(join(cwd, ".bumpy/_config.json"), JSON.stringify({ channels }));
    writeFileSync(join(cwd, ".bumpy/api.md"), "---\ncore: major\n---\n\nRemove an API.\n");

    const preview = (channel: string) => {
      const output = execFileSync("node", [cli, "status", "--json", "--channel", channel], options);
      return JSON.parse(output).releases.map(
        (release: { newVersion: string }) => release.newVersion,
      );
    };

    expect(preview("alpha")).toEqual(["3.0.0-alpha.0"]);
    const object = execFileSync("git", ["hash-object", "-w", "package.json"], options).trim();
    for (const tag of ["core@3.0.0-alpha.0", "core@2.5.1-alpha.8"]) {
      execFileSync("git", ["update-ref", "refs/tags/" + tag, object], options);
    }
    expect(preview("alpha")).toEqual(["3.0.0-alpha.1"]);
    execFileSync("git", ["update-ref", "refs/tags/core@3.0.0-alpha.1", object], options);
    writeFileSync(join(cwd, ".bumpy/fix.md"), "---\ncore: patch\n---\n\nFix parsing.\n");
    expect(preview("beta")).toEqual(["3.0.0-beta.0"]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
