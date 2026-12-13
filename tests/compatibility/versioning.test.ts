import { test } from "bun:test";
import { expectVersions } from "./expectVersions.js";
import { planReleases } from "./planReleases.js";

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
  const packages = Object.entries(versions).map(([name, version]) => ({ name, version }));
  const plans = planReleases(packages, changes, groups);

  expectVersions(plans, fixture.changesets, fixture.bumpy);
});
