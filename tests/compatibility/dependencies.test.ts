import { expect, test } from "bun:test";
import { expectVersions } from "./expectVersions.js";
import { planReleases } from "./planReleases.js";

const core = { name: "core", version: "2.0.0" };
const editor = { name: "editor", version: "1.0.0" };
const ranges = [
  { range: "^2.0.0", bump: "minor", patch: false },
  { range: "^2.0.0", bump: "major", patch: true },
  { range: "workspace:^", bump: "minor", patch: false },
  { range: "workspace:^", bump: "major", patch: true },
  { range: "workspace:~", bump: "patch", patch: false },
  { range: "workspace:~", bump: "minor", patch: true },
  { range: "workspace:^2.0.0", bump: "minor", patch: false },
  { range: "workspace:^2.0.0", bump: "major", patch: true },
] as const;

const targets = { patch: "2.0.1", minor: "2.1.0", major: "3.0.0" };

test.each(ranges)("$range after a $bump release of core", (fixture) => {
  const { range, bump, patch } = fixture;
  const plans = planReleases(
    [core, { ...editor, dependencies: { core: range } }],
    [{ id: "change", summary: "Update core.", releases: [{ name: "core", type: bump }] }],
  );
  const coreOnly = { core: targets[bump] };
  const withEditor = { ...coreOnly, editor: "1.0.1" };
  expectVersions(plans, patch ? withEditor : coreOnly);
});

test("only Changesets treats workspace:* as an exact pin", () => {
  const plans = planReleases(
    [core, { ...editor, dependencies: { core: "workspace:*" } }],
    [{ id: "fix", summary: "Fix core.", releases: [{ name: "core", type: "patch" }] }],
  );
  expectVersions(plans, { core: "2.0.1", editor: "1.0.1" }, { core: "2.0.1" });
});

const major = { name: "core", type: "major" } as const;
const breaking = [{ id: "api", summary: "Remove an API.", releases: [major] }];

test("propagates patches through exact pins and stops at a compatible range", () => {
  const plans = planReleases(
    [
      core,
      { ...editor, dependencies: { core: "^2.0.0" } },
      { name: "ui", version: "4.0.0", dependencies: { editor: "1.0.0" } },
      { name: "app", version: "5.0.0", dependencies: { ui: "^4.0.0" } },
    ],
    breaking,
  );
  expectVersions(plans, { core: "3.0.0", editor: "1.0.1", ui: "4.0.1" });
});

test("always propagates a patch through compatible ranges and terminates a cycle", () => {
  const plans = planReleases(
    [
      { ...core, dependencies: { editor: "^1.0.0" } },
      { ...editor, dependencies: { core: "^2.0.0" } },
    ],
    [{ id: "fix", summary: "Fix core.", releases: [{ name: "core", type: "patch" }] }],
    { dependencyUpdates: "always" },
  );
  expectVersions(plans, { core: "2.0.1", editor: "1.0.1" });
});

test("preserves an explicit minor release when a dependency requires a patch", () => {
  const plans = planReleases(
    [core, { ...editor, dependencies: { core: "^2.0.0" } }],
    [
      ...breaking,
      { id: "feature", summary: "Add a command.", releases: [{ name: "editor", type: "minor" }] },
    ],
  );
  expectVersions(plans, { core: "3.0.0", editor: "1.1.0" });
});

test("distinguishes peer, optional and development dependencies outside the range", () => {
  const range = { core: "^2.0.0" };
  const plans = planReleases(
    [
      core,
      { name: "plugin", version: "1.0.0", peerDependencies: range },
      { name: "adapter", version: "1.0.0", optionalDependencies: range },
      { name: "demo", version: "1.0.0", devDependencies: range },
    ],
    breaking,
  );
  const expected = {
    changesets: { core: "major", plugin: "patch", adapter: "patch", demo: "none" },
    bumpy: { core: "major", plugin: "major", adapter: "patch" },
  };
  for (const tool of ["changesets", "bumpy"] as const) {
    const bumps = plans[tool].releases.map(({ name, type }) => [name, type]);
    expect(Object.fromEntries(bumps), tool).toEqual(expected[tool]);
  }
});
