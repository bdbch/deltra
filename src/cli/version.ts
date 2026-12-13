import { allowFormatter } from "../changelog/loadFormatter.js";
import { action, preview } from "./action.js";
import { stageVersion } from "../execution/stageVersion.js";
import { describePlan } from "./describePlan.js";
export const version = action(
  "version",
  "Apply local versions and changelogs.",
  {
    snapshot: { type: "string", description: "Create a snapshot in a disposable stable checkout." },
    "allow-formatter": allowFormatter,
    "dry-run": preview,
  },
  async (root, args) => {
    const dryRun = !!args["dry-run"];
    const { files, paths, plan, warnings } = await stageVersion(
      root,
      dryRun,
      !!args["allow-formatter"],
      args.snapshot,
    );
    if (!dryRun) files.apply();
    const message =
      describePlan(plan) +
      (paths.length ? "\n" + (dryRun ? "Would update " : "Updated ") + paths.join(", ") : "");
    return {
      message,
      data: { ...plan, paths, dryRun },
      warnings,
    };
  },
);
