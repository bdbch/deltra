import { sections } from "./readProject.js";
import type { Package } from "./readProject.js";
import { dependencyChanges } from "./dependencyChanges.js";

export function planningPackages(packages: Package[]) {
  const byName = new Map(packages.map((p) => [p.name, p]));
  return packages.map((pkg) => ({
    name: pkg.name,
    version: pkg.version,
    channel: pkg.channel,
    group: pkg.group,
    dependencies: sections
      .flatMap((key) => Object.keys(pkg.data[key] ?? {}))
      .filter((name) => byName.has(name)),
    updatesFor: (versions: Map<string, string>) => dependencyChanges(pkg, versions, byName),
  }));
}
