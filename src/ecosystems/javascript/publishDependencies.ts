import { prerelease } from "semver";
import type { Package } from "./readProject.js";

/** Resolve workspace pins using the versions that the package manager will pack. */
export function publishDependencies(
  pkg: Package,
  packages: Map<string, Package>,
  versions = new Map<string, string>(),
) {
  const dependencies: { dep: string; spec: string; local: Package; target: string }[] = [];
  if (!pkg.publishable) return dependencies;
  const stable = !prerelease(versions.get(pkg.name) ?? pkg.version);
  for (const section of ["dependencies", "optionalDependencies", "peerDependencies"] as const) {
    for (const [dep, spec] of Object.entries(pkg.data[section] ?? {})) {
      const local = packages.get(dep);
      if (!local || dep === pkg.name) continue;
      if (!local.publishable)
        throw new Error(pkg.name + " depends on private or excluded package " + dep);
      const version = versions.get(dep) ?? local.version;
      const shorthand = /^workspace:[*^~]$/.test(spec);
      if (shorthand && stable && prerelease(version))
        throw new Error(
          pkg.name +
            " would publish a prerelease dependency on " +
            dep +
            " (" +
            spec +
            " resolves to " +
            version +
            ")",
        );
      dependencies.push({
        dep,
        spec,
        local,
        target: shorthand ? version : spec.replace(/^workspace:/, ""),
      });
    }
  }
  return dependencies;
}
