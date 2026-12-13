import { prerelease } from "semver";
import type { Intent, Bump } from "../deltrafiles/parseIntent.js";
import type { Package } from "../ecosystems/javascript/readProject.js";
import { dependencyChanges } from "../ecosystems/javascript/dependencyChanges.js";
import type { Lifecycle } from "./lifecycle.js";
import { nextVersion } from "./nextVersion.js";
import type { Candidate } from "./nextVersion.js";

export type Plan = ReturnType<typeof plan>;
const rank = { patch: 1, minor: 2, major: 3 };

/** Compute releases from the original versions until no stronger bumps remain. */
export function plan(
  packages: Package[],
  intents: Intent[],
  state: Record<string, Lifecycle> = {},
) {
  const byName = new Map(packages.map((p) => [p.name, p]));
  const candidates = new Map<string, Candidate>();
  const domains = new Map<string, Candidate[]>();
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
    const current = previous?.channel ?? prerelease(version)?.slice(0, -1).join(".");
    if (current !== undefined && current !== channel)
      item.reasons.add(channel ? "Switch to " + channel : "Finalize prerelease");
    candidates.set(name, item);
    const key =
      group && group.versioning !== "independent" ? "group:" + group.name : "package:" + name;
    if (!domains.has(key)) domains.set(key, []);
    domains.get(key)!.push(item);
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
      request(item, type, intent.id + " (" + type + ")");
    }

  const versions = new Map<string, string>();
  const targets = new Map<string, ReturnType<typeof nextVersion>>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const members of domains.values()) {
      const active = members.filter((p) => p.reasons.size);
      if (!active.length) continue;
      const group = byName.get(members[0]!.name)!.group;
      const releasing = group?.versioning === "fixed" ? members : active;
      const target = nextVersion(members, active);
      for (const item of releasing) {
        if (group && group.versioning !== "independent")
          item.reasons.add(group.versioning + " group " + group.name);
        versions.set(item.name, target.version);
        targets.set(item.name, target);
      }
    }
    for (const pkg of packages) {
      for (const update of dependencyChanges(pkg, versions, byName)) {
        if (
          update.type &&
          request(candidates.get(pkg.name)!, update.type, update.section + ": " + update.name)
        )
          changed = true;
      }
    }
  }
  const releases = [];
  const edits = [];
  for (const pkg of packages) {
    const { name, version, channel } = pkg;
    const updates = dependencyChanges(pkg, versions, byName);
    if (updates.some((u) => u.from !== u.to))
      edits.push({ name, updates: updates.filter((u) => u.from !== u.to) });
    const target = targets.get(name);
    if (!target) continue;
    const item = candidates.get(name)!;
    const prior = item.previous;
    const entries = intents.flatMap((i) =>
      Object.hasOwn(i.changes, name)
        ? [{ id: i.id, summary: i.summary, type: i.changes[name]! }]
        : [],
    );
    const history = [...(prior?.entries ?? []), ...entries];
    if (channel) {
      const counters = prior?.target === target.target ? prior.counters : {};
      next.set(name, {
        version: target.version,
        baseline: prior?.baseline ?? version,
        target: target.target,
        channel,
        counters: { ...counters, [channel]: target.counter! },
        entries: history,
      });
    } else next.delete(name);
    releases.push({
      name,
      oldVersion: version,
      newVersion: target.version,
      reasons: [...item.reasons],
      entries: channel ? entries : history,
      updates,
    });
  }
  return {
    releases,
    edits,
    consumed: intents.map((i) => i.id),
    state: { schemaVersion: 1, packages: Object.fromEntries(next) },
  };
}
