import type { assembleReleasePlan } from "@changesets/assemble-release-plan";

type PlanArguments = Parameters<typeof assembleReleasePlan>;

export const config: PlanArguments[2] = {
  fixed: [],
  linked: [],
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
};

export function workspace(packages: PlanArguments[1]["packages"]): PlanArguments[1] {
  return {
    rootDir: "/repo",
    rootPackage: { dir: "/repo", packageJson: { name: "root", version: "0.0.0", private: true } },
    tool: { type: "npm" },
    packages,
  };
}
