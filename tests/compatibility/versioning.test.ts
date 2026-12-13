import { assembleReleasePlan as planChangesets } from "@changesets/assemble-release-plan";
import { assembleReleasePlan as planBumpy, DEFAULT_CONFIG, DependencyGraph } from "@varlock/bumpy";
import { expect, test } from "bun:test";

const versions = { core: "1.2.3", react: "1.4.0", vue: "2.0.0" };
const members = Object.keys(versions);
const independent = { core: "1.2.4", react: "1.5.0" };
const fixed = { core: "2.1.0", react: "2.1.0", vue: "2.1.0" };

const cases = [
  { strategy: "independent", changesets: independent, bumpy: independent },
  { strategy: "fixed", changesets: fixed, bumpy: fixed },
  {
    strategy: "linked",
    // Changesets shares the target version. Bumpy shares only the bump type.
    changesets: { core: "2.1.0", react: "2.1.0" },
    bumpy: { core: "1.3.0", react: "1.5.0" },
  },
];

test.each(cases)("$strategy releases with an unchanged highest-version member", (fixture) => {
  const groups = {
    fixed: fixture.strategy === "fixed" ? [members] : [],
    linked: fixture.strategy === "linked" ? [members] : [],
  };
  const changes = [
    {
      id: "fix",
      summary: "Fix core parsing.",
      releases: [{ name: "core", type: "patch" as const }],
    },
    {
      id: "api",
      summary: "Add a React hook.",
      releases: [{ name: "react", type: "minor" as const }],
    },
  ];
  const packages = Object.entries(versions).map(([name, version]) => ({
    name,
    version,
    dir: "/repo/packages/" + name,
    relativeDir: "packages/" + name,
    packageJson: { name, version },
    private: false,
    dependencies: {},
    devDependencies: {},
    optionalDependencies: {},
    peerDependencies: {},
  }));

  const changesets = planChangesets(
    structuredClone(changes),
    {
      rootDir: "/repo",
      rootPackage: { dir: "/repo", packageJson: { name: "root", version: "0.0.0", private: true } },
      tool: { type: "npm" },
      packages,
    },
    {
      ...groups,
      access: "public",
      baseBranch: "main",
      changedFilePatterns: ["**"],
      changelog: false,
      commit: false,
      format: false,
      ignore: [],
      privatePackages: { version: true, tag: false },
      updateInternalDependencies: "patch",
      ___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH: {
        onlyUpdatePeerDependentsWhenOutOfRange: true,
        updateInternalDependents: "out-of-range",
      },
      snapshot: { useCalculatedVersion: false, prereleaseTemplate: null },
    },
    undefined,
  );
  const workspace = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const bumpy = planBumpy(changes, workspace, new DependencyGraph(workspace), {
    ...DEFAULT_CONFIG,
    ...groups,
  });

  for (const tool of ["changesets", "bumpy"] as const) {
    const { releases } = { changesets, bumpy }[tool];
    const targets = releases.map(({ name, newVersion }) => [name, newVersion]);
    expect(targets.length, tool).toBe(Object.keys(fixture[tool]).length);
    expect(Object.fromEntries(targets), tool).toEqual(fixture[tool]);
  }
});
