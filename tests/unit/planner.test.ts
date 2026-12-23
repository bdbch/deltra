import { planningPackages } from "../../src/ecosystems/javascript/planningPackages.js";
import { test, expect } from "bun:test";
import { project } from "../project.js";
import { prepare } from "../../src/execution/prepare.js";
import { plan } from "../../src/core/plan.js";

const packages = {
  "package.json": { private: true, workspaces: ["packages/*"] },
  "packages/core/package.json": { name: "core", version: "1.2.3" },
  "packages/react/package.json": { name: "react", version: "1.4.0" },
  "packages/vue/package.json": { name: "vue", version: "2.0.0" },
  ".deltra/a.md": "---\ncore: patch\nreact: minor\n---\nUpdate API.",
  ".deltra/b.md": "---\nreact: patch\n---\nFix.",
};
test.each([
  ["independent", { core: "1.2.4", react: "1.5.0" }],
  ["linked", { core: "2.1.0", react: "2.1.0" }],
  ["fixed", { core: "2.1.0", react: "2.1.0", vue: "2.1.0" }],
] as const)("Deltra matches the %s fixture", (versioning, expected) => {
  const { root } = project({
    ...packages,
    "deltra.yaml": { groups: { all: { versioning, packages: ["*"] } } },
  });
  const prepared = prepare(root);
  expect(Object.fromEntries(prepared.plan.releases.map((r) => [r.name, r.newVersion]))).toEqual(
    expected,
  );
  expect(plan(planningPackages(prepared.project.packages), prepared.intents)).toEqual(
    prepared.plan,
  );
});
test("stable ranges stay stable while fixed alpha and beta groups release", () => {
  const { root } = project({
    ...packages,
    "packages/react/package.json": {
      name: "react",
      version: "1.4.0",
      dependencies: { core: "^1.2.3" },
    },
    "packages/ui/package.json": {
      name: "ui",
      version: "2.0.0",
      dependencies: { core: "workspace:*" },
    },
    "deltra.yaml": {
      groups: {
        core: { packages: ["core", "vue"], versioning: "fixed", prerelease: "alpha" },
        ui: { packages: ["ui"], versioning: "fixed", prerelease: "beta" },
        react: { packages: ["react"] },
      },
    },
  });
  const result = prepare(root).plan;
  expect(result.releases.map((r) => r.newVersion)).toEqual([
    "2.0.1-alpha.0",
    "1.5.0",
    "2.0.1-beta.0",
    "2.0.1-alpha.0",
  ]);
  expect(result.edits).toEqual([]);
});
test("major peer bumps propagate through pins and stop at compatible ranges", () => {
  const { root } = project({
    ...packages,
    "deltra.yaml": { groups: { all: { packages: ["**"] } } },
    ".deltra/a.md": "---\ncore: major\n---\nBreak API.",
    "packages/react/package.json": {
      name: "react",
      version: "1.4.0",
      peerDependencies: { core: "workspace:^1.0.0" },
    },
    "packages/vue/package.json": {
      name: "vue",
      version: "2.0.0",
      dependencies: { react: "workspace:*" },
    },
    "packages/app/package.json": {
      name: "app",
      version: "1.0.0",
      dependencies: { vue: "^2.0.0" },
      devDependencies: { core: "1.2.3" },
    },
  });
  const result = prepare(root).plan;
  expect(result.releases.map((r) => r.newVersion)).toEqual(["2.0.0", "2.0.0", "2.0.1"]);
  expect(result.edits.map((e) => e.updates[0]?.to)).toEqual(["2.0.0", "workspace:^2.0.0"]);
});
test("an always-update cycle reaches a fixed point", () => {
  const { root } = project({
    ...packages,
    "deltra.yaml": {
      dependencyUpdates: "always",
      groups: { all: { packages: ["**"] } },
    },
    "packages/core/package.json": {
      name: "core",
      version: "1.0.0",
      dependencies: { vue: "^2.0.0" },
    },
    "packages/vue/package.json": {
      name: "vue",
      version: "2.0.0",
      dependencies: { core: "^1.0.0" },
    },
  });
  expect(prepare(root).plan.releases.map((r) => r.newVersion)).toEqual(["1.0.1", "1.5.0", "2.0.1"]);
});
test("planning a long chain visits each dependent a bounded number of times", () => {
  const { root } = project({
    "deltra.yaml": { groups: { default: { packages: ["example"] } } },
  });
  const [base] = prepare(root).project.packages;
  const packages = Array.from({ length: 400 }, (_, i) => ({
    ...base!,
    name: "pkg-" + i,
    data: i ? { dependencies: { ["pkg-" + (i - 1)]: "1.0.0" } } : {},
  }));
  let visits = 0;
  const inputs = planningPackages(packages).map((p) => ({
    ...p,
    updatesFor(versions: Map<string, string>) {
      visits++;
      return p.updatesFor(versions);
    },
  }));
  const intents = [{ id: "change", summary: "Feature", changes: { "pkg-0": "major" as const } }];
  const releases = plan(inputs, intents).releases;
  expect(releases).toHaveLength(packages.length);
  expect(visits).toBeLessThanOrEqual(2 * packages.length);
  const reversed = plan(inputs.reverse(), intents).releases;
  expect(reversed.reverse()).toEqual(releases);
});
test("scoped planning only consumes empty waivers when opted in and the target has work", () => {
  const { root } = project({
    ...packages,
    "deltra.yaml": { groups: { all: { packages: ["**"] } } },
    ".deltra/a-waiver.md": "---\n---\nDocs only.\n",
    ".deltra/b.md": "---\nreact: patch\n---\nFix.\n",
  });
  const prepared = prepare(root);
  const inputs = planningPackages(prepared.project.packages);
  const reactScope = new Set(["react"]);
  const vueScope = new Set(["vue"]);

  expect(plan(inputs, prepared.intents, {}, reactScope).consumed).toEqual(["b.md"]);
  expect(plan(inputs, prepared.intents, {}, reactScope, true).consumed).toEqual([
    "a-waiver.md",
    "b.md",
  ]);
  expect(plan(inputs, prepared.intents, {}, vueScope, true).consumed).toEqual([]);
});
