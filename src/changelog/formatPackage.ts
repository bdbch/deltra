import type { Plan } from "../core/plan.js";
export type Release = Plan["releases"][number];
export function formatPackage(release: Release) {
  const items = release.entries.map((e) => e.summary);
  for (const dep of release.updates) items.push("Update " + dep.name + " to " + dep.version + ".");
  if (!items.length) items.push(...release.reasons.map((reason) => reason + "."));
  return items.map((item) => "- " + item.replaceAll("\n", "\n  ")).join("\n");
}
