import type { Plan } from "../core/plan.js";
export function describePlan(plan: Plan) {
  const lines = plan.releases.map(
    (r) => r.name + " " + r.oldVersion + " -> " + r.newVersion + "\n  " + r.reasons.join(", "),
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
  return lines.join("\n") || "No pending releases.";
}
