import { test, expect } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { project } from "./project.js";
import { cli } from "./cli.js";
import { publish } from "../src/publish/publish.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";

test("rehearse a complete release train without uploading", async () => {
  const { root, write } = project({ "package.json": { name: "@deltra/cli", version: "0.0.0" } });
  async function release(prerelease: string | null, version: string, bump?: string) {
    write("deltra.yaml", {
      prerelease,
      groups: { default: { packages: ["@deltra/cli"] } },
    });
    if (bump)
      write(
        ".deltra/" + bump + ".md",
        "---\n'@deltra/cli': " + bump + "\n---\nRelease " + bump + ".",
      );
    const preview = JSON.parse(cli(root, "version", "--dry-run", "--json").stdout);
    expect(preview.releases[0].newVersion).toBe(version);
    expect(cli(root, "version").status).toBe(0);
    const p = readProject(root);
    expect(p.packages[0]?.version).toBe(version);
    const registry = await publish(
      p,
      {
        inspect: async () => ({ versions: [], tags: {}, registry: "local" }),
        write: async () => {
          throw Error("unexpected upload");
        },
      },
      true,
      1,
    );
    expect(registry[0]?.tag).toBe(prerelease ?? "latest");
    expect(JSON.parse(cli(root, "version", "--json").stdout).paths).toEqual([]);
  }
  await release("alpha", "0.1.0-alpha.0", "minor");
  await release("beta", "0.1.0-beta.0");
  await release("rc", "1.0.0-rc.0", "major");
  await release(null, "1.0.0");
  expect(existsSync(join(root, ".deltra/prerelease.json"))).toBe(false);
  expect(readFileSync(join(root, "CHANGELOG.md"), "utf8")).toContain(
    "## 1.0.0\n\n- Release minor.\n- Release major.",
  );
});
