import { test } from "bun:test";
import { expectVersions } from "./expectVersions.js";
import { planReleases } from "./planReleases.js";

const core = { name: "core", version: "2.0.0" };
const editor = { name: "editor", version: "1.0.0" };
const changes = [
  {
    id: "api",
    summary: "Add a core command.",
    releases: [{ name: "core", type: "minor" as const }],
  },
];

const packages = [
  core,
  { ...editor, dependencies: { core: "^2.0.0" } },
  { name: "ui", version: "1.1.0-beta.3", dependencies: { core: "^2.0.0" } },
];

test("a stable minor release satisfies both dependents' ranges", () => {
  expectVersions(planReleases(packages, changes), { core: "2.1.0" });
});

// Both planners take one channel per run. Bumpy adds suffixes after planning.
test.each(["alpha", "beta"])(
  "releasing core on %s pulls in stable and beta dependents",
  (channel) => {
    const plans = planReleases(packages, changes, { channel });
    expectVersions(
      plans,
      {
        core: `2.1.0-${channel}.0`,
        editor: `1.0.1-${channel}.0`,
        ui: `1.1.0-${channel}.4`,
      },
      { core: "2.1.0", editor: "1.0.1", ui: "1.1.0" },
    );
  },
);

const exactAlpha = "^2.0.0 || 2.1.0-alpha.0";
const alphaRange = "^2.0.0 || ^2.1.0-alpha.0";

test.each([
  { range: exactAlpha, channel: "alpha" },
  { range: alphaRange, channel: "alpha" },
  { range: alphaRange, channel: "beta" },
])("$range accepts the first $channel release without a dependent bump", ({ range, channel }) => {
  const plans = planReleases([core, { ...editor, dependencies: { core: range } }], changes, {
    channel,
  });
  expectVersions(plans, { core: `2.1.0-${channel}.0` }, { core: "2.1.0" });
});

test("an exact alpha alternative excludes beta", () => {
  const plans = planReleases([core, { ...editor, dependencies: { core: exactAlpha } }], changes, {
    channel: "beta",
  });
  expectVersions(
    plans,
    { core: "2.1.0-beta.0", editor: "1.0.1-beta.0" },
    { core: "2.1.0", editor: "1.0.1" },
  );
});

test("only Changesets propagates an alpha release through workspace:*", () => {
  const plans = planReleases(
    [core, { ...editor, dependencies: { core: "workspace:*" } }],
    changes,
    {
      channel: "alpha",
    },
  );
  expectVersions(plans, { core: "2.1.0-alpha.0", editor: "1.0.1-alpha.0" }, { core: "2.1.0" });
});
