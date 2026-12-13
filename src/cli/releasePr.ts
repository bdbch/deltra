import { allowFormatter } from "../changelog/loadFormatter.js";
import { formatPackage } from "../changelog/formatPackage.js";
import { formatReleasePr, maxPrBodyLength, truncatePrBody } from "../changelog/formatReleasePr.js";
import type { ReleasePrContext } from "../changelog/formatter.js";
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
    const { files, paths, plan, project, formatter, date, changelogs, warnings } =
      await stageVersion(root, dryRun, !!args["allow-formatter"], undefined, true);
    let url;
    let body;
    const summary = describePlan(plan);
    if (paths.length) {
      const byName = new Map(project.packages.map((p) => [p.name, p]));
      const formatContext = { schemaVersion: 1 as const, date, releases: plan.releases };
      const context: ReleasePrContext = {
        schemaVersion: 1,
        date,
        monorepo: project.monorepo,
        base,
        branch,
        releases: plan.releases.map((release) => {
          const pkg = byName.get(release.name);
          let pkgChangelog = changelogs.get(release.name);
          if (pkgChangelog === undefined) {
            pkgChangelog = formatter.formatPackage
              ? formatter.formatPackage(structuredClone({ ...formatContext, release }))
              : formatPackage(release);
            if (typeof pkgChangelog !== "string" || !pkgChangelog.trim())
              throw new Error("Expected Markdown for " + release.name);
          }
          return {
            ...release,
            channel: pkg?.channel ?? null,
            publishable: pkg?.publishable ?? true,
            group: pkg?.group
              ? { name: pkg.group.name, versioning: pkg.group.versioning }
              : undefined,
            changelog: pkgChangelog,
          };
        }),
        edits: plan.edits,
        consumed: plan.consumed,
      };
      if (formatter.formatReleasePr) {
        body = formatter.formatReleasePr(structuredClone(context));
        if (typeof body !== "string" || !body.trim())
          throw new Error("Expected Markdown from formatReleasePr.");
        if (body.length > maxPrBodyLength) {
          body = truncatePrBody(body, maxPrBodyLength);
          warnings.push("Truncated the custom release PR body to fit GitHub's size limit.");
        }
      } else {
        body = formatReleasePr(context);
      }
      if (!dryRun) {
        const provider = github(root);
        releaseBranch(root, base, branch, files);
        url = await provider.pull(base, branch, body);
      }
    }
    return {
      message: [summary, url].filter(Boolean).join("\n"),
      data: { ...plan, base, branch, dryRun, paths, url, body },
      warnings,
    };
  },
);
