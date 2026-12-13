import type { Project } from "../ecosystems/javascript/readProject.js";

export type ReleaseTarget = {
  kind: "group" | "package";
  name: string;
  packages: Set<string>;
};

export type TargetSelector = {
  group?: string;
  package?: string;
};

/** Resolve an explicit --group or --package selector into a release target. */
export function resolveReleaseTarget(
  project: Project,
  selector?: TargetSelector,
): ReleaseTarget | undefined {
  if (!selector?.group && !selector?.package) return undefined;
  if (selector.group && selector.package)
    throw new Error("Choose either --group or --package, not both.");
  if (selector.group) {
    const group = project.config.groups.find((g) => g.name === selector.group);
    if (!group) throw new Error("Unknown group: " + selector.group);
    const packages = new Set(
      project.packages.filter((p) => p.group?.name === group.name).map((p) => p.name),
    );
    return { kind: "group", name: group.name, packages };
  }
  const pkg = project.packages.find((p) => p.name === selector.package);
  if (!pkg) throw new Error("Unknown package: " + selector.package);
  if (pkg.group && pkg.group.versioning !== "independent")
    throw new Error(
      pkg.name +
        " belongs to " +
        pkg.group.versioning +
        " group " +
        pkg.group.name +
        ". Use --group " +
        pkg.group.name +
        ".",
    );
  return { kind: "package", name: pkg.name, packages: new Set([pkg.name]) };
}

/** Enumerate every configured group and every ungrouped package as a release target. */
export function discoverReleaseTargets(project: Project): ReleaseTarget[] {
  const targets: ReleaseTarget[] = [];
  for (const group of project.config.groups) {
    const packages = new Set(
      project.packages.filter((p) => p.group?.name === group.name).map((p) => p.name),
    );
    if (packages.size) targets.push({ kind: "group", name: group.name, packages });
  }
  for (const pkg of project.packages) {
    if (!pkg.group)
      targets.push({ kind: "package", name: pkg.name, packages: new Set([pkg.name]) });
  }
  return targets;
}

/** Convert a target name into a valid Git branch path segment. */
export function sanitizeBranchSegment(name: string) {
  const segment = name
    .split("/")
    .map((part) =>
      part
        .replace(/[~^:?*[\]\\\s]+/g, "-")
        .replace(/\.{2,}/g, "-")
        .replace(/@\{/g, "-")
        .replace(/^\.+|\.+$/g, "")
        .replace(/\.lock$/i, "-lock"),
    )
    .filter(Boolean)
    .join("/");
  if (!segment) throw new Error("Cannot derive a Git branch name from target: " + name);
  return segment;
}

/** Build the Git branch name for a release target under a shared prefix. */
export function targetBranch(prefix: string, target: ReleaseTarget) {
  const cleanPrefix = prefix.replace(/\/+$/, "");
  return cleanPrefix + "/" + sanitizeBranchSegment(target.name);
}

/** Format a release PR title and commit subject for an optional target. */
export function targetTitle(target?: ReleaseTarget) {
  return target ? "Version packages (" + target.name + ")" : "Version packages";
}
