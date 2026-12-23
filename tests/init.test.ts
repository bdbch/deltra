import { afterEach, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../src/cli/index.ts", import.meta.url));
let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "deltra-init-"));
});

afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

function run(...args: string[]) {
  return spawnSync(process.execPath, ["run", "--bun", cli, ...args], { cwd, encoding: "utf8" });
}

test("init previews and applies the same changes, then does nothing", () => {
  writeFileSync(join(cwd, "package.json"), '{"name":"example","version":"1.0.0"}');
  const preview = run("init", "--dry-run", "--json");
  expect(preview.status).toBe(0);
  expect(preview.stderr).toBe("");
  expect(JSON.parse(preview.stdout)).toEqual({
    schemaVersion: 1,
    command: "init",
    dryRun: true,
    changes: ["deltra.yaml", ".deltra/"],
  });
  expect(readdirSync(cwd)).toEqual(["package.json"]);

  const result = run("init", "--json");
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({ ...JSON.parse(preview.stdout), dryRun: false });
  expect(readFileSync(join(cwd, "deltra.yaml"), "utf8")).toBe(
    'groups:\n  default:\n    packages: ["**"]\n',
  );
  expect(readdirSync(join(cwd, ".deltra"))).toEqual([]);
  expect(run("check").status).toBe(0);

  writeFileSync(join(cwd, ".deltra/fix.md"), "existing intent");
  const repeat = run("init", "--json");
  expect(repeat.status).toBe(0);
  expect(JSON.parse(repeat.stdout).changes).toEqual([]);
  expect(readFileSync(join(cwd, ".deltra/fix.md"), "utf8")).toBe("existing intent");
});

test("init preserves a workspace's existing config", () => {
  writeFileSync(join(cwd, "package.json"), '{"private":true,"workspaces":["packages/*"]}');
  writeFileSync(join(cwd, "deltra.yaml"), "prerelease: beta\n");
  const result = run("init");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(".deltra/");
  expect(readFileSync(join(cwd, "deltra.yaml"), "utf8")).toBe("prerelease: beta\n");
});

test("a leading dry-run flag never writes to a pnpm workspace", () => {
  writeFileSync(join(cwd, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
  const result = run("--dry-run", "init");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("Would create");
  expect(readdirSync(cwd)).toEqual(["pnpm-workspace.yaml"]);
});

test.each([undefined, "{", "null"])("init rejects a missing or invalid manifest (%s)", (input) => {
  if (input) writeFileSync(join(cwd, "package.json"), input);
  const result = run("init", "--json");
  expect(result.status).toBe(1);
  expect(JSON.parse(result.stdout).error).toContain("package.json");
  expect(readdirSync(cwd)).toEqual(input ? ["package.json"] : []);
});

test("init checks both paths before writing", () => {
  writeFileSync(join(cwd, "package.json"), "{}");
  writeFileSync(join(cwd, ".deltra"), "existing file");
  const result = run("init");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(".deltra");
  expect(readdirSync(cwd).sort()).toEqual([".deltra", "package.json"]);
});

test("init rejects a directory at the config path", () => {
  writeFileSync(join(cwd, "package.json"), "{}");
  mkdirSync(join(cwd, "deltra.yaml"));
  const result = run("init");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("deltra.yaml");
  expect(readdirSync(cwd).sort()).toEqual(["deltra.yaml", "package.json"]);
});

test("a misspelled dry-run flag fails before writing", () => {
  writeFileSync(join(cwd, "package.json"), "{}");
  const result = run("init", "--dryrun");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("--dryrun");
  expect(readdirSync(cwd)).toEqual(["package.json"]);
});
