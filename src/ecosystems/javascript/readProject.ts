import { catalog } from "./catalog.js";
import picomatch from "picomatch";
import { valid } from "semver";
import { readConfig } from "../../config/readConfig.js";
import { discover } from "./discover.js";

export const sections = [
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
  "devDependencies",
] as const;
export type Section = (typeof sections)[number];
export type Project = ReturnType<typeof readProject>;
export type Package = Project["packages"][number];

export function readProject(root: string, config = readConfig(root)) {
  const { rootPackage, children, ...workspace } = discover(root);
  const include =
    !workspace.monorepo ||
    (config.includeRoot ?? !!(rootPackage?.data.name && !rootPackage.data.private));
  if (include && !rootPackage) throw new Error("Cannot include a root without package.json.");
  const all = include && rootPackage ? [rootPackage, ...children] : children;
  const seen = new Set<string>();
  const candidates = all.map((pkg) => {
    const { name, version } = pkg.data;
    if (!name || !/^(@[\w.~+-]+\/)?[\w~][\w.~+-]*$/.test(name))
      throw new Error("Invalid package name in " + pkg.dir + "/package.json");
    if (seen.has(name)) throw new Error("Duplicate package: " + name);
    seen.add(name);
    return { ...pkg, name, version };
  });
  const warnings: string[] = [];
  function select(patterns: string[], names: string[]) {
    const matches = new Set<string>();
    for (const pattern of patterns) {
      const match = picomatch(pattern, { nonegate: true });
      const found = names.filter((name) => pattern === name || match(name));
      if (!found.length) {
        if (!picomatch.scan(pattern).isGlob) throw new Error("Unknown package: " + pattern);
        warnings.push("No packages matched " + pattern);
      }
      for (const name of found) matches.add(name);
    }
    return matches;
  }
  const ignored = select(config.ignore, [...seen]);
  const names = [...seen].filter((n) => !ignored.has(n));
  const excluded = select(config.publish?.exclude ?? [], names);
  const owners = new Map<string, (typeof config.groups)[number]>();
  for (const group of config.groups) {
    const includePatterns = group.packages.filter((p) => !p.startsWith("!"));
    if (!includePatterns.length)
      throw new Error("Group " + group.name + " needs a positive package pattern.");
    const negatives = group.packages
      .filter((p) => p.startsWith("!"))
      .map((p) => picomatch(p.slice(1), { nonegate: true }));
    for (const name of select(includePatterns, names)) {
      if (negatives.some((match) => match(name))) continue;
      const other = owners.get(name);
      if (other) throw new Error(name + " belongs to both " + other.name + " and " + group.name);
      owners.set(name, group);
    }
  }
  const ungrouped = names.filter((name) => !owners.has(name));
  if (ungrouped.length)
    throw new Error(
      "Ungrouped package" +
        (ungrouped.length === 1 ? ": " : "s: ") +
        ungrouped.join(", ") +
        ". Add each package to a group or ignore it.",
    );
  let catalogs: ReturnType<typeof catalog> | undefined;
  const packages = candidates
    .filter((p) => !ignored.has(p.name))
    .map((p) => {
      if (!p.version || valid(p.version) !== p.version)
        throw new Error("Expected a SemVer version for " + p.name);
      const group = owners.get(p.name);
      for (const section of sections) {
        for (const [dep, range] of Object.entries(p.data[section] ?? {})) {
          if (range.startsWith("catalog:") && names.includes(dep)) {
            catalogs ??= catalog(root, workspace.tool);
            p.data[section]![dep] = catalogs.resolve(range, dep, p.name, section);
          }
          if (range.startsWith("workspace:") && !names.includes(dep))
            throw new Error(p.name + " requires an unmanaged workspace package: " + dep);
        }
      }
      return {
        ...p,
        version: p.version,
        group,
        publishable: !p.data.private && !excluded.has(p.name),
        channel: group ? group.prerelease : config.prerelease,
        updates: group?.dependencyUpdates ?? config.dependencyUpdates,
      };
    });
  return {
    root,
    ...workspace,
    publisher: config.publish?.tool ?? workspace.tool,
    catalogs,
    packages,
    config,
    warnings,
    ignoredDirs: candidates.filter((p) => ignored.has(p.name)).map((p) => p.dir),
  };
}
