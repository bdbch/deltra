import { allowFormatter } from "../changelog/loadFormatter.js";
import { action, preview } from "./action.js";
import { stageVersion } from "../execution/stageVersion.js";
import { describePlan } from "./describePlan.js";
import { releaseBranch } from "../git/releaseBranch.js";
import { github } from "../providers/github.js";

export const releasePr = action(
  "release-pr",
  "Create or update a GitHub release pull request.",
  {
    base: { type: "string", description: "Base branch (default main)." },
    branch: { type: "string", description: "Release branch (default deltra/release)." },
    "allow-formatter": allowFormatter,
    "dry-run": preview,
  },
  async (root, args) => {
    const dryRun = !!args["dry-run"];
    const base = args.base ?? "main";
    const branch = args.branch ?? "deltra/release";
    const { files, paths, plan, warnings } = await stageVersion(
      root,
      dryRun,
      !!args["allow-formatter"],
    );
    let url;
    const summary = describePlan(plan);
    if (paths.length && !dryRun) {
      const provider = github(root);
      releaseBranch(root, base, branch, files);
      url = await provider.pull(
        base,
        branch,
        "## Release plan\n\n" + summary.replaceAll("\n", "\n\n"),
      );
    }
    return {
      message: [summary, url].filter(Boolean).join("\n"),
      data: { ...plan, base, branch, dryRun, paths, url },
      warnings,
    };
  },
);
