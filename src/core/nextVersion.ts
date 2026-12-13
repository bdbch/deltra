import { channelCounters } from "./channelCounters.js";
import { inc, rsort, valid } from "semver";
import type { Bump } from "../deltrafiles/parseIntent.js";
import type { Lifecycle } from "./lifecycle.js";

export type Candidate = {
  name: string;
  version: string;
  channel: string | null;
  previous?: Lifecycle;
  type?: Bump;
  reasons: Set<string>;
};
export function nextVersion(members: Candidate[], active: Candidate[]) {
  const baselines = members.map((p) => p.previous?.baseline ?? p.version);
  const base = rsort(baselines)[0]!;
  const types = new Set(active.map((p) => p.type));
  const type = (["major", "minor", "patch"] as const).find((t) => types.has(t));
  const targets = members.map((p) => p.previous?.target ?? p.version.split("-")[0]!.split("+")[0]!);
  if (type) targets.push(inc(base, type)!);
  const target = rsort(targets)[0]!;
  const channel = active[0]!.channel;
  if (!channel) return { target, version: target };
  const counters = members.map((p) => {
    const counts = channelCounters(p, target);
    return Object.hasOwn(counts, channel) ? counts[channel]! : -1;
  });
  const counter = Math.max(-1, ...counters) + 1;
  const version = target + "-" + channel + "." + counter;
  if (!valid(version) || !Number.isSafeInteger(counter))
    throw new Error("Cannot determine prerelease version for " + active[0]!.name);
  return { target, version, counter };
}
