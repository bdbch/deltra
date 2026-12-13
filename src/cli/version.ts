import { allowFormatter } from "../changelog/loadFormatter.js";
import { action, preview } from "./action.js";
import { stageVersion } from "../execution/stageVersion.js";
import { describePlan } from "./describePlan.js";
export const version = action(
  "version",
  "Apply local versions and changelogs.",
  {
    group: { type: "string", description: "Scope versioning to a configured release group." },
    package: { type: "string", description: "Scope versioning to a single package." },
    snapshot: { type: "string", description: "Create a snapshot in a disposable stable checkout." },
    "allow-formatter": allowFormatter,
    "dry-run": preview,
  },
  async (root, args) => {
    const dryRun = !!args["dry-run"];
    const { files, paths, plan, target, warnings } = await stageVersion(
      root,
      dryRun,
      !!args["allow-formatter"],
      args.snapshot,
      false,
      { group: args.group, package: args.package },
    );
    if (!dryRun) files.apply();
    const message =
      describePlan(plan) +
      (paths.length ? "\n" + (dryRun ? "Would update " : "Updated ") + paths.join(", ") : "");
    return {
      message,
      data: {
        ...plan,
        ...(target ? { target: { kind: target.kind, name: target.name } } : {}),
        paths,
        dryRun,
      },
      warnings,
    };
  },
);
