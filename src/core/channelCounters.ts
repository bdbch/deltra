import { prerelease } from "semver";
import type { Candidate } from "./nextVersion.js";

/** Adopt the manifest counter when a project has no Deltra state yet. */
export function channelCounters(item: Candidate, target: string): Record<string, number> {
  if (item.previous?.target === target) return item.previous.counters;
  if (!item.version.startsWith(target + "-")) return {};
  const pre = prerelease(item.version);
  const count = pre?.at(-1);
  if (!pre || pre.length < 2 || typeof count !== "number") return {};
  return { [pre.slice(0, -1).join(".")]: count };
}
