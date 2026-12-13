import type { Plan } from "../core/plan.js";
export function describePlan(plan: Plan) {
  const lines = plan.releases.map((r) =>
    [
      r.name + " " + r.oldVersion + " -> " + r.newVersion,
      ...r.entries.map((e) => e.summary.split("\n")[0]),
      r.reasons.join(", "),
    ].join("\n  "),
  );
  for (const edit of plan.edits)
    for (const update of edit.updates)
      lines.push(
        edit.name +
          " " +
          update.section +
          "." +
          update.name +
          " " +
          update.from +
          " -> " +
          update.to,
      );
  if (plan.consumed.length) lines.push("Deltrafiles: " + plan.consumed.join(", "));
  if (plan.partial.length) lines.push("Partial deltrafiles: " + plan.partial.join(", "));
  return lines.join("\n") || "No pending releases.";
}
