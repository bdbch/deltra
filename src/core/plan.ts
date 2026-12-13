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
) {
  const consumed = new Set(Object.values(state).flatMap((p) => p.entries.map((entry) => entry.id)));
  for (const intent of intents) {
    if (consumed.has(intent.id))
      throw new Error(
        intent.id +
          " was already released. Remove the duplicate or give a new note a unique filename.",
      );
  }
  const { targets, candidates, versions, next } = resolveTargets(packages, intents, state);
  const releases = [];
  const edits = [];
  for (const pkg of packages) {
    const { name, version, channel } = pkg;
    const updates = pkg.updatesFor(versions, state);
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
  return {
    releases,
    edits,
    consumed: intents.map((i) => i.id),
    state: { schemaVersion: 1, packages: Object.fromEntries(next) },
  };
}
