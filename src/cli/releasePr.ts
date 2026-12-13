import { loadFormatter, allowFormatter } from "../changelog/loadFormatter.js";
import { action, preview } from "./action.js";
import { prepare } from "../execution/prepare.js";
import { versionFiles } from "../execution/versionFiles.js";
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
    const prepared = prepare(root);
    const formatter = await loadFormatter(prepared, dryRun, !!args["allow-formatter"]);
    const { files, lock } = versionFiles(
      prepared,
      new Date().toISOString().slice(0, 10),
      dryRun,
      formatter,
    );
    const paths = files.paths;
    if (dryRun && lock) paths.push(lock);
    let url;
    const summary = describePlan(prepared.plan);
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
      data: { ...prepared.plan, base, branch, dryRun, paths, url },
      warnings: prepared.project.warnings,
    };
  },
);
