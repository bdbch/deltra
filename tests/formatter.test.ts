import { test, expect } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { project } from "./project.js";
import { cli } from "./cli.js";
test.each(["ts", "mjs"])("a trusted %s formatter only runs on apply", (ext) => {
  const { root } = project({
    "deltra.yaml":
      "formatter: ./custom." + ext + '\ngroups:\n  default:\n    packages: ["example"]\n',
    ".deltra/fix.md": "---\nexample: patch\n---\nFix.",
    ["custom." + ext]:
      'import {writeFileSync} from "node:fs"; writeFileSync("loaded","");export default {formatPackage(ctx' +
      (ext === "ts" ? ": any" : "") +
      '){return "Release "+ctx.release.newVersion}}',
  });
  expect(cli(root, "version", "--dry-run", "--allow-formatter").status).toBe(0);
  expect(cli(root, "version").status).toBe(1);
  expect(existsSync(join(root, "loaded"))).toBe(false);
  expect(cli(root, "version", "--allow-formatter").status).toBe(0);
  expect(readFileSync(join(root, "CHANGELOG.md"), "utf8")).toContain("Release 1.0.1");
});
