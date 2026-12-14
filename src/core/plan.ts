import { channelCounters } from "./channelCounters.js";
import type { Intent } from "../deltrafiles/parseIntent.js";
import type { Lifecycle } from "./lifecycle.js";
import { resolveTargets } from "./resolveTargets.js";
import type { PlanningPackage } from "./resolveTargets.js";
export type Plan = ReturnType<typeof plan>;
export function plan<T extends string>(
  packages: PlanningPackage<T>[],
  intents: Intent[],
  state: Record<string, Lifecycle> = {},
  scope?: Set<string>,
  includeEmptyIntents = false,
) {
  const allStateEntries = new Set(
    Object.values(state).flatMap((p) => p.entries.map((entry) => entry.id)),
  );
  for (const intent of intents) {
    const names = Object.keys(intent.changes);
    const duplicate = names.length
      ? names.some((name) => state[name]?.entries.some((entry) => entry.id === intent.id))
      : allStateEntries.has(intent.id);
    if (duplicate)
      throw new Error(
        intent.id +
          " was already released. Remove the duplicate or give a new note a unique filename.",
      );
  }
  const { targets, candidates, versions, next } = resolveTargets(packages, intents, state, scope);
  const releases = [];
  const edits = [];
  for (const pkg of packages) {
    if (scope && !scope.has(pkg.name)) continue;
    const { name, version, channel } = pkg;
    const updates = [...pkg.updatesFor(versions, state)];
    if (scope) {
      const seen = new Set(updates.map((u) => u.section + ":" + u.name));
      for (const u of pkg.outOfRangeFor?.(versions, state) ?? []) {
        if (!seen.has(u.section + ":" + u.name)) updates.push(u);
      }
    }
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
      const counters = channelCounters(item, target.target);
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
  const consumed: string[] = [];
  const partial: string[] = [];
  const empty: string[] = [];
  for (const intent of intents) {
    if (!scope) {
      consumed.push(intent.id);
      continue;
    }
    const keys = Object.keys(intent.changes);
    if (!keys.length) {
      empty.push(intent.id);
      continue;
    }
    const matched = keys.filter((key) => scope.has(key));
    if (!matched.length) continue;
    if (matched.length === keys.length) consumed.push(intent.id);
    else partial.push(intent.id);
  }
  if (
    scope &&
    includeEmptyIntents &&
    empty.length &&
    (releases.length || edits.length || consumed.length || partial.length)
  ) {
    const consumedIds = new Set([...consumed, ...empty]);
    consumed.length = 0;
    for (const intent of intents) {
      if (consumedIds.has(intent.id)) consumed.push(intent.id);
    }
  }
  return {
    releases,
    edits,
    consumed,
    partial,
    state: { schemaVersion: 1, packages: Object.fromEntries(next) },
  };
}
