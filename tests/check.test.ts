import { afterEach, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readConfig } from "../src/config/readConfig.js";

const cli = fileURLToPath(new URL("../src/cli/index.ts", import.meta.url));
let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "deltra-check-"));
  writeFileSync(join(cwd, "package.json"), '{"name":"example","version":"1.0.0"}');
});

afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

function check(...args: string[]) {
  return spawnSync(process.execPath, ["run", "--bun", cli, "check", ...args], {
    cwd,
    encoding: "utf8",
  });
}

test("check works without Git or a config and creates no files", () => {
  const result = check("--json");
  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");
  expect(JSON.parse(result.stdout)).toEqual({ schemaVersion: 1, command: "check", valid: true });
  expect(readdirSync(cwd)).toEqual(["package.json"]);
});

test("check accepts a config with only comments", () => {
  writeFileSync(join(cwd, "deltra.yaml"), "# Use defaults\n");
  expect(check().status).toBe(0);
});

test("groups inherit global settings and can explicitly select stable releases", () => {
  writeFileSync(
    join(cwd, "deltra.yaml"),
    `prerelease: alpha
dependencyUpdates: always
groups:
  core:
    packages: ["@demo/core"]
    versioning: fixed
  extensions:
    packages: ["@demo/extension-*"]
    prerelease: null
    dependencyUpdates: out-of-range
`,
  );
  expect(readConfig(cwd).groups).toMatchObject([
    { name: "core", prerelease: "alpha", versioning: "fixed", dependencyUpdates: "always" },
    {
      name: "extensions",
      prerelease: null,
      versioning: "independent",
      dependencyUpdates: "out-of-range",
    },
  ]);
});

test.each([
  ["includeRoot: 'false'", "includeRoot"],
  ["groups: { ui: { packages: [] } }", "groups.ui.packages"],
  ["groups: { ui: { packages: [ui], versioning: other } }", "groups.ui.versioning"],
  ["groups: { ui: { packages: [ui], typo: true } }", "typo"],
  ["prerelease: alpha.01", "prerelease"],
  ["dependencyUpdates: sometimes", "dependencyUpdates"],
  ["ignore: [", "line"],
  ["ignore: []\nignore: []", "line"],
  ["null", "object"],
  ['""', "object"],
  ["unknown: true", "unknown"],
  ["provider: gitlab", "provider"],
  ["provider: { type: gitlab }", "provider"],
  ["provider: { type: github, url: ftp://example.com }", "provider"],
  ["provider: { type: github, url: https://user:pass@ghe.example.com }", "provider"],
  ["provider: { type: github, remote: '   ' }", "provider"],
  ["provider: { type: github, remote: '--upload-pack=evil' }", "provider"],
  ["provider: { type: github, extra: true }", "provider"],
] as const)("check rejects %s", (input, field) => {
  writeFileSync(join(cwd, "deltra.yaml"), input);
  const result = check("--json");
  expect(result.status).toBe(1);
  expect(result.stderr).toBe("");
  const output = JSON.parse(result.stdout);
  expect(output.valid).toBe(false);
  expect(output.error).toContain("deltra.yaml");
  expect(output.error).toContain(field);
});

test("check reports errors on stderr in text mode", () => {
  writeFileSync(join(cwd, "deltra.yaml"), "releases: {strategy: invalid}");
  const result = check();
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("releases.strategy");
});

test("check never silently skips coverage checks", () => {
  expect(check("--since", "main").status).toBe(1);
});

test("check accepts shorthand and object provider configuration", () => {
  writeFileSync(join(cwd, "deltra.yaml"), "provider: github\n");
  expect(check().status).toBe(0);
  expect(readConfig(cwd).provider).toEqual({ type: "github" });

  writeFileSync(
    join(cwd, "deltra.yaml"),
    `provider:
  type: github
  url: https://ghe.example.com/api/v3
  remote: upstream
`,
  );
  expect(check().status).toBe(0);
  expect(readConfig(cwd).provider).toEqual({
    type: "github",
    url: "https://ghe.example.com/api/v3",
    remote: "upstream",
  });
});

test("check emits a schema for YAML editors", () => {
  const result = check("--schema");
  expect(result.status).toBe(0);
  const schema = JSON.parse(result.stdout);
  expect(schema.additionalProperties).toBe(false);
  expect(schema.properties.dependencyUpdates.enum).toEqual(["out-of-range", "always"]);
  expect(schema.properties.provider.anyOf[0].enum).toContain("github");
  expect(schema.properties.provider.anyOf[0].enum).toContain("tangled");
  expect(schema.properties.provider.anyOf).toContainEqual({
    type: "object",
    properties: {
      type: { type: "string", const: "github" },
      url: { type: "string", format: "uri" },
      remote: { type: "string", pattern: "^[^\\s-]\\S*$" },
    },
    required: ["type"],
    additionalProperties: false,
  });
  expect(schema.properties.provider.anyOf).toContainEqual({
    type: "object",
    properties: {
      type: { type: "string", const: "tangled" },
      url: { type: "string", format: "uri" },
      remote: { type: "string", pattern: "^[^\\s-]\\S*$" },
      pdsUrl: { type: "string", format: "uri" },
    },
    required: ["type"],
    additionalProperties: false,
  });
});
