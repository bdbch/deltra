import { test, expect } from "bun:test";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse } from "yaml";
import { project } from "./project.js";
import { cli } from "./cli.js";
import { readConfig } from "../src/config/readConfig.js";

test("check documentation links, YAML examples and the local quickstart", () => {
  const { root } = project({ "package.json": { name: "example", version: "1.2.3" } });
  for (const file of ["README.md", ...readdirSync("docs").map((f) => "docs/" + f)]) {
    const text = readFileSync(file, "utf8");
    for (const [, link] of text.matchAll(/\]\(([^)]+)\)/g)) {
      if (link!.startsWith("https:")) continue;
      expect(existsSync(join(dirname(file), link!.split("#")[0]!)), link).toBe(true);
    }
    for (const [, yaml] of text.matchAll(/\x60{3}yaml\n([\s\S]*?)\x60{3}/g)) {
      if (file.includes("github-actions")) expect(parse(yaml!)).toHaveLength(1);
      else readConfig(root, yaml);
    }
  }
  const guide = readFileSync("docs/README.md", "utf8");
  const commands = guide.split("\n").filter((l) => l.startsWith("deltra "));
  expect(commands).toHaveLength(7);
  for (const command of commands) {
    const args = command
      .match(/"[^"]*"|[^\s]+/g)!
      .slice(1)
      .map((s) => s.replaceAll('"', ""));
    const result = cli(root, ...args);
    expect(result.status, result.stderr).toBe(0);
  }
  expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version).toBe("1.2.4");
});
