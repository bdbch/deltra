import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
export function cli(cwd: string, ...args: string[]) {
  return spawnSync(
    process.execPath,
    ["run", "--bun", fileURLToPath(new URL("../src/cli/index.ts", import.meta.url)), ...args],
    { cwd, encoding: "utf8", env: { ...process.env, CI: "true" } },
  );
}
