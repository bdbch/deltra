import { prepare } from "../execution/prepare.js";
import { describePlan } from "./describePlan.js";
import { action } from "./action.js";
export const status = action("status", "Preview releases and their reasons.", {}, (root) => {
  const { project, plan } = prepare(root);
  return { message: describePlan(plan), data: plan, warnings: project.warnings };
});
