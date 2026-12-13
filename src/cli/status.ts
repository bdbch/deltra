import { prepare } from "../execution/prepare.js";
import { describePlan } from "./describePlan.js";
import { action } from "./action.js";
export const status = action(
  "status",
  "Preview releases and their reasons.",
  {
    group: { type: "string", description: "Scope preview to a configured release group." },
    package: { type: "string", description: "Scope preview to a single package." },
  },
  (root, args) => {
    const { project, plan, target } = prepare(root, undefined, {
      group: args.group,
      package: args.package,
    });
    return {
      message: describePlan(plan),
      data: target ? { ...plan, target: { kind: target.kind, name: target.name } } : plan,
      warnings: project.warnings,
    };
  },
);
