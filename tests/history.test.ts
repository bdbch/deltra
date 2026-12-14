import { test, expect } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { project } from "./project.js";
import { prepare } from "../src/execution/prepare.js";
import { versionFiles } from "../src/execution/versionFiles.js";
import { publish } from "../src/publish/publish.js";
import { plan } from "../src/core/plan.js";
import { planningPackages } from "../src/ecosystems/javascript/planningPackages.js";

test("ten release cycles preserve group history and stable dependencies", async () => {
  const names = [
    "core",
    "react",
    "vue",
    "extension-bold",
    "extension-italic",
    "extension-table",
    "ui-button",
    "ui-dropdown",
    "playground",
  ];
  const { root, write } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    ...Object.fromEntries(
      names.map((name) => [
        "packages/" + name + "/package.json",
        {
          name,
          version: "1.0.0",
          ...(name.startsWith("extension") ? { dependencies: { core: "^1.0.0" } } : {}),
        },
      ]),
    ),
  });
  const previous = new Map(names.map((name) => [name, ["1.0.0"]]));
  async function cycle(
    channel: string | null,
    changes: Record<string, string>,
    expected: Record<string, string>,
  ) {
    write("deltra.yaml", {
      ignore: ["playground"],
      groups: {
        core: { packages: ["core", "react", "vue"], versioning: "fixed", prerelease: channel },
        extensions: { packages: ["extension-*"], prerelease: null },
        ui: { packages: ["ui-*"], versioning: "linked", prerelease: "beta" },
      },
    });
    const id = "round-" + ++round + ".md";
    if (Object.keys(changes).length)
      write(".deltra/" + id, "---\n" + JSON.stringify(changes) + "\n---\nChange " + round);
    const prepared = prepare(root);
    const actual = prepared.plan.releases;
    expect(Object.fromEntries(actual.map((r) => [r.name, r.newVersion]))).toEqual(expected);
    const state = JSON.parse(
      existsSync(join(root, ".deltra/prerelease.json"))
        ? readFileSync(join(root, ".deltra/prerelease.json"), "utf8")
        : "{}",
    ).packages;
    expect(
      plan(
        planningPackages([...prepared.project.packages].reverse()),
        prepared.intents,
        state,
      ).releases.reverse(),
    ).toEqual(actual);
    versionFiles(prepared, "2026-01-01", false).files.apply();
    const after = prepare(root);
    expect(after.plan.releases).toEqual([]);
    expect(after.intents).toEqual([]);
    const preview = await publish(
      after.project,
      {
        inspect: async (p) => ({ versions: previous.get(p.name)!, tags: {}, registry: "local" }),
        write: async () => {
          throw Error("unexpected upload");
        },
      },
      true,
      3,
    );
    for (const [name, version] of Object.entries(expected)) {
      expect(preview.find((p) => p.name === name)).toMatchObject({
        action: "publish",
        tag: version.split("-")[1]?.split(".")[0] ?? "latest",
      });
      previous.get(name)!.push(version);
      expect(readFileSync(join(root, "packages", name, "CHANGELOG.md"), "utf8")).toContain(
        "## " + version,
      );
    }
    expect(preview.some((p) => p.name === "playground")).toBe(false);
  }
  let round = 0;
  const core = (v: string) => ({ core: v, react: v, vue: v });
  await cycle("alpha", { core: "major" }, core("2.0.0-alpha.0"));
  await cycle("alpha", { react: "patch" }, core("2.0.0-alpha.1"));
  await cycle("alpha", { "extension-bold": "minor" }, { "extension-bold": "1.1.0" });
  await cycle("alpha", { "ui-button": "minor" }, { "ui-button": "1.1.0-beta.0" });
  await cycle("beta", {}, core("2.0.0-beta.0"));
  await cycle("alpha", {}, core("2.0.0-alpha.2"));
  await cycle("rc", {}, core("2.0.0-rc.0"));
  await cycle(
    null,
    {},
    {
      ...core("2.0.0"),
      "extension-bold": "1.1.1",
      "extension-italic": "1.0.1",
      "extension-table": "1.0.1",
    },
  );
  await cycle(null, { "ui-dropdown": "patch" }, { "ui-dropdown": "1.1.0-beta.1" });
  await cycle(null, {}, {});
  expect(prepare(root).plan.state.packages.core).toBeUndefined();
  expect(
    prepare(root).project.packages.find((p) => p.name === "extension-bold")?.data.dependencies
      ?.core,
  ).toBe("^2.0.0");
});
