import { initializeProject } from "../execution/initializeProject.js";
import { action, preview } from "./action.js";
export const init = action(
  "init",
  "Set up Deltra in the current project.",
  { "dry-run": preview },
  (root, args) => {
    const dryRun = !!args["dry-run"];
    const changes = initializeProject(root, dryRun);
    const message = changes.length
      ? (dryRun ? "Would create " : "Created ") + changes.join(" and ") + "."
      : "Deltra is already initialized.";
    return { message, data: { dryRun, changes } };
  },
);
