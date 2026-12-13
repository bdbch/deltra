import { prerelease } from "semver";
import type { Intent, Bump } from "../deltrafiles/parseIntent.js";
import type { Lifecycle } from "./lifecycle.js";
import { nextVersion } from "./nextVersion.js";
import type { Candidate } from "./nextVersion.js";

export type Update<T extends string = string> = {
  name: string;
  section: T;
  from: string;
  to: string;
  type?: Bump;
  version: string;
};
export type PlanningPackage<T extends string = string> = {
  name: string;
  version: string;
  channel: string | null;
  group?: { name: string; versioning: "independent" | "fixed" | "linked" };
  dependencies: string[];
  updatesFor: (versions: Map<string, string>, state?: Record<string, Lifecycle>) => Update<T>[];
  outOfRangeFor?: (versions: Map<string, string>, state?: Record<string, Lifecycle>) => Update<T>[];
};
const rank = { patch: 1, minor: 2, major: 3 };

/** Compute releases from the original versions until no stronger bumps remain. */
export function resolveTargets(
  packages: PlanningPackage[],
  intents: Intent[],
  state: Record<string, Lifecycle> = {},
  scope?: Set<string>,
) {
  const byName = new Map(packages.map((p) => [p.name, p]));
  const candidates = new Map<string, Candidate>();
  const domains = new Map<string, Candidate[]>();
  const domainOf = new Map<string, Candidate[]>();
  const dependents = new Map<string, Set<PlanningPackage>>();
  const next = new Map(Object.entries(state));
  for (const [name, entry] of next) {
    if (byName.get(name)?.version !== entry.version)
      throw new Error(
        "Stale prerelease state for " +
          name +
          ". Restore the matching manifest or migrate the state.",
      );
  }
  for (const pkg of packages) {
    const { name, version, channel, group } = pkg;
    const previous = next.get(name);
    const item: Candidate = { name, version, channel, previous, reasons: new Set() };
    const pre = prerelease(version);
    const current =
      previous?.channel ??
      (pre && typeof pre.at(-1) === "number" && pre.length > 1
        ? pre.slice(0, -1).join(".")
        : pre?.join("."));
    if ((!scope || scope.has(name)) && current !== undefined && current !== channel)
      item.reasons.add(channel ? "Switch to " + channel : "Finalize prerelease");
    candidates.set(name, item);
    const key =
      group && group.versioning !== "independent" ? "group:" + group.name : "package:" + name;
    if (!domains.has(key)) domains.set(key, []);
    domains.get(key)!.push(item);
    domainOf.set(name, domains.get(key)!);
    for (const dependency of pkg.dependencies) {
      if (!dependents.has(dependency)) dependents.set(dependency, new Set());
      dependents.get(dependency)!.add(pkg);
    }
  }

  function request(item: Candidate, type: Bump, reason: string) {
    item.reasons.add(reason);
    if (item.type && rank[item.type] >= rank[type]) return false;
    item.type = type;
    return true;
  }
  for (const intent of intents)
    for (const [name, type] of Object.entries(intent.changes)) {
      const item = candidates.get(name);
      if (!item) throw new Error("Unknown package: " + name);
      if (scope && !scope.has(name)) continue;
      request(item, type, intent.id + " (" + type + ")");
    }

  const versions = new Map<string, string>();
  if (scope) {
    for (const pkg of packages) {
      if (!scope.has(pkg.name)) continue;
      for (const update of pkg.outOfRangeFor?.(versions, state) ?? []) {
        if (update.type)
          request(candidates.get(pkg.name)!, update.type, update.section + ": " + update.name);
      }
    }
  }
  const targets = new Map<string, ReturnType<typeof nextVersion>>();
  const pending = new Set(domains.values());
  while (pending.size) {
    const affected = new Set<PlanningPackage>();
    for (const members of pending) {
      const active = members.filter((p) => p.reasons.size && (!scope || scope.has(p.name)));
      if (!active.length) continue;
      const group = byName.get(members[0]!.name)!.group;
      const releasing = group?.versioning === "fixed" ? members : active;
      const target = nextVersion(members, active);
      for (const item of releasing) {
        if (scope && !scope.has(item.name)) continue;
        if (group && group.versioning !== "independent")
          item.reasons.add(group.versioning + " group " + group.name);
        if (versions.get(item.name) === target.version) continue;
        versions.set(item.name, target.version);
        for (const dependent of dependents.get(item.name) ?? []) affected.add(dependent);
        targets.set(item.name, target);
      }
    }
    pending.clear();
    for (const pkg of affected) {
      if (scope && !scope.has(pkg.name)) continue;
      for (const update of pkg.updatesFor(versions, state)) {
        if (
          update.type &&
          request(candidates.get(pkg.name)!, update.type, update.section + ": " + update.name)
        )
          pending.add(domainOf.get(pkg.name)!);
      }
    }
  }
  return { targets, candidates, versions, next };
}
