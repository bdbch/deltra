import { assembleReleasePlan as planChangesets } from "@changesets/assemble-release-plan";
import { assembleReleasePlan as planBumpy, DEFAULT_CONFIG, DependencyGraph } from "@varlock/bumpy";
import { config, workspace } from "./changesets.js";

type Manifest = {
  name: string;
  version: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
};

type Options = {
  fixed?: string[][];
  linked?: string[][];
  dependencyUpdates?: "out-of-range" | "always";
  channel?: string;
};

/** Run both reference planners with the same manifests and release requests. */
export function planReleases(
  manifests: Manifest[],
  changes: Parameters<typeof planChangesets>[0],
  { fixed = [], linked = [], dependencyUpdates = "out-of-range", channel }: Options = {},
) {
  const packages = manifests.map((packageJson) => ({
    dependencies: {},
    devDependencies: {},
    optionalDependencies: {},
    peerDependencies: {},
    ...packageJson,
    dir: "/repo/packages/" + packageJson.name,
    relativeDir: "packages/" + packageJson.name,
    private: false,
    packageJson,
  }));
  const changesets = planChangesets(
    structuredClone(changes),
    workspace(packages),
    {
      ...config,
      fixed,
      linked,
      ___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH: {
        ...config.___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH,
        updateInternalDependents: dependencyUpdates,
      },
    },
    channel ? { mode: "pre", tag: channel } : undefined,
  );
  const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
  const bumpy = planBumpy(
    changes,
    byName,
    new DependencyGraph(byName),
    {
      ...DEFAULT_CONFIG,
      fixed,
      linked,
      updateInternalDependencies: dependencyUpdates === "always" ? "patch" : "out-of-range",
    },
    { prereleasePreid: channel },
  );

  return { changesets, bumpy };
}
