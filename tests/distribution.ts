import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "cross-spawn";

const temp = mkdtempSync(join(tmpdir(), "deltra-install-"));
const binary = resolve("dist", process.platform === "win32" ? "deltra.exe" : "deltra");
const bundle = resolve("dist/cli.js");
function run(cwd: string, cmd: string, ...args: string[]) {
  const result = spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    timeout: 120000,
    env: {
      ...process.env,
      YARN_ENABLE_IMMUTABLE_INSTALLS: "false",
      YARN_NODE_LINKER: "node-modules",
      npm_config_cache: join(temp, "cache"),
    },
  });
  assert.equal(
    result.status,
    0,
    cmd + " " + args.join(" ") + "\n" + (result.error ?? result.stderr) + result.stdout,
  );
  return result.stdout.trim();
}
try {
  const archive = run(
    process.cwd(),
    "npm",
    "pack",
    "--silent",
    "--ignore-scripts",
    "--pack-destination",
    temp,
  );
  const tools = process.argv.slice(2);
  for (const tool of tools.length ? tools : ["npm", "pnpm", "yarn", "bun"]) {
    const root = join(temp, tool);
    mkdirSync(root);
    const version = run(root, tool, "--version").split("\n").at(-1);
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({
        name: "example",
        version: "1.0.0",
        type: "module",
        ...(tool === "npm" ? {} : { packageManager: tool + "@" + version }),
        devDependencies: { "@deltra/cli": "file:" + join(temp, archive).replaceAll("\\", "/") },
      }),
    );
    run(
      root,
      tool,
      "install",
      ...(tool === "yarn" ? [] : ["--ignore-scripts"]),
      ...(tool === "npm" ? ["--no-audit", "--no-fund"] : []),
    );
    const cli = join(
      root,
      "node_modules/.bin",
      process.platform === "win32" ? "deltra.cmd" : "deltra",
    );
    run(root, cli, "init");
    run(root, cli, "add", "--bump", "minor", "--summary", "Add a feature.");
    const plan = run(root, cli, "status", "--json");
    assert.equal(JSON.parse(plan).releases[0].newVersion, "1.1.0");
    assert.equal(run(root, binary, "status", "--json"), plan);
    assert.equal(run(root, "bun", "run", "--bun", bundle, "status", "--json"), plan);
    run(root, cli, "version");
    assert.equal(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version, "1.1.0");
    assert.deepEqual(JSON.parse(run(root, binary, "version", "--json")).paths, []);
    console.log(tool + " " + version + " passed");
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
