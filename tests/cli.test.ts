import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import manifest from "../package.json" with { type: "json" };

test.each([
  { invocation: "delt", args: [], expected: manifest.description },
  { invocation: "delt --help", args: ["--help"], expected: manifest.description },
  { invocation: "delt --version", args: ["--version"], expected: manifest.version },
])("$invocation exits successfully and prints $expected", ({ args, expected }) => {
  const result = spawnSync(process.execPath, ["run", "--bun", "src/cli/index.ts", ...args], {
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
  });

  expect(result.status).toBe(0);
  expect(result.stdout).toContain(expected);
});
