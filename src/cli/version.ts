import { action, preview } from "./action.js";
import { prepare } from "../execution/prepare.js";
import { versionFiles } from "../execution/versionFiles.js";
import { describePlan } from "./describePlan.js";
export const version = action(
  "version",
  "Apply local versions and changelogs.",
  { "dry-run": preview },
  (root, args) => {
    const dryRun = !!args["dry-run"];
    const prepared = prepare(root);
    const { files, lock } = versionFiles(prepared, new Date().toISOString().slice(0, 10), dryRun);
    if (!dryRun) files.apply();
    const paths = files.paths;
    if (dryRun && lock) paths.push(lock);
    const message =
      describePlan(prepared.plan) +
      (paths.length ? "\n" + (dryRun ? "Would update " : "Updated ") + paths.join(", ") : "");
    return {
      message,
      data: { ...prepared.plan, paths, dryRun },
      warnings: prepared.project.warnings,
    };
  },
);
