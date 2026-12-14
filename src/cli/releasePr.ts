import { allowFormatter } from "../changelog/loadFormatter.js";
import { formatPackage } from "../changelog/formatPackage.js";
import { formatReleasePr, maxPrBodyLength, truncatePrBody } from "../changelog/formatReleasePr.js";
import type { ReleasePrContext } from "../changelog/formatter.js";
import { readSnapshot } from "../execution/prepare.js";
import {
  discoverReleaseTargets,
  sanitizeBranchSegment,
  targetBranch,
  targetTitle,
  type ReleaseTarget,
} from "../execution/targets.js";
import { stageVersion } from "../execution/stageVersion.js";
import { releaseBranch } from "../git/releaseBranch.js";
import { createProvider, resolveProviderConfig, type Provider } from "../providers/index.js";
import { action, preview } from "./action.js";
import { describePlan } from "./describePlan.js";

function renderPrBody(
  staged: Awaited<ReturnType<typeof stageVersion>>,
  base: string,
  branch: string,
) {
  const { plan, project, target, formatter, date, changelogs, warnings } = staged;
  const byName = new Map(project.packages.map((p) => [p.name, p]));
  const formatContext = { schemaVersion: 1 as const, date, releases: plan.releases };
  const context: ReleasePrContext = {
    schemaVersion: 1,
    date,
    monorepo: project.monorepo,
    base,
    branch,
    ...(target ? { target: { kind: target.kind, name: target.name } } : {}),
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
        group: pkg?.group ? { name: pkg.group.name, versioning: pkg.group.versioning } : undefined,
        changelog: pkgChangelog,
      };
    }),
    edits: plan.edits,
    consumed: plan.consumed,
    ...(plan.partial.length ? { partial: plan.partial } : {}),
  };
  if (formatter.formatReleasePr) {
    let body = formatter.formatReleasePr(structuredClone(context));
    if (typeof body !== "string" || !body.trim())
      throw new Error("Expected Markdown from formatReleasePr.");
    if (body.length > maxPrBodyLength) {
      body = truncatePrBody(body, maxPrBodyLength);
      warnings.push("Truncated the custom release PR body to fit GitHub's size limit.");
    }
    return body;
  }
  return formatReleasePr(context);
}

function resolveTargetBranches(prefix: string, targets: ReleaseTarget[]) {
  const counts = new Map<string, number>();
  for (const target of targets) {
    const branch = targetBranch(prefix, target);
    counts.set(branch, (counts.get(branch) ?? 0) + 1);
  }
  const cleanPrefix = prefix.replace(/\/+$/, "");
  return new Map(
    targets.map((target) => {
      const branch = targetBranch(prefix, target);
      if ((counts.get(branch) ?? 0) > 1) {
        return [target, cleanPrefix + "/" + target.kind + "/" + sanitizeBranchSegment(target.name)];
      }
      return [target, branch];
    }),
  );
}

export const releasePr = action(
  "release-pr",
  "Create or update a release pull request.",
  {
    base: { type: "string", description: "Base branch (default main)." },
    branch: {
      type: "string",
      description: "Release branch or prefix in per-target mode (default deltra/release).",
    },
    group: { type: "string", description: "Scope the release PR to a configured release group." },
    package: { type: "string", description: "Scope the release PR to a single package." },
    mode: { type: "string", description: "Release PR mode: single or per-target." },
    provider: {
      type: "string",
      description: "Git forge provider (default from deltra.yaml or github).",
    },
    "allow-formatter": allowFormatter,
    "dry-run": preview,
  },
  async (root, args) => {
    const dryRun = !!args["dry-run"];
    const base = args.base ?? "main";
    if (args.mode !== undefined && args.mode !== "single" && args.mode !== "per-target")
      throw new Error("Choose --mode single or per-target.");
    const hasExplicitTarget = !!(args.group || args.package);
    if (args.mode === "per-target" && hasExplicitTarget)
      throw new Error("Cannot combine --mode per-target with --group or --package.");

    const loaded = readSnapshot(root);
    const { project } = loaded;
    const providerConfig = resolveProviderConfig(project.config.provider, args.provider);
    const remote = providerConfig.remote ?? "origin";
    const mode = hasExplicitTarget
      ? "single"
      : (args.mode ?? project.config.releasePr?.mode ?? "single");

    if (mode === "per-target") {
      const prefix = args.branch ?? "deltra/release";
      const targets = discoverReleaseTargets(project);
      const branches = resolveTargetBranches(prefix, targets);
      const warningSet = new Set(project.warnings);
      const results = [];
      let provider: Provider | undefined;
      let consumeEmpty = loaded.intents.some((intent) => !Object.keys(intent.changes).length);
      for (const target of targets) {
        const staged = await stageVersion(
          root,
          dryRun,
          !!args["allow-formatter"],
          undefined,
          true,
          target,
          loaded,
          consumeEmpty,
        );
        for (const w of staged.warnings) warningSet.add(w);
        if (!staged.paths.length) continue;
        consumeEmpty = false;
        const branch = branches.get(target)!;
        const title = targetTitle(target);
        const body = renderPrBody(staged, base, branch);
        let url;
        if (!dryRun) {
          provider ??= createProvider(root, providerConfig);
          provider.validatePull?.();
          releaseBranch(root, base, branch, staged.files, title, remote);
          url = await provider.pull(base, branch, body, title);
        }
        results.push({
          target: { kind: target.kind, name: target.name },
          base,
          branch,
          title,
          ...staged.plan,
          paths: staged.paths,
          url,
          body,
        });
      }
      const message =
        results
          .map((item) =>
            [item.title + " (" + item.branch + ")", describePlan(item), item.url]
              .filter(Boolean)
              .join("\n"),
          )
          .join("\n\n") || "No pending releases.";
      return {
        message,
        data: { mode, base, dryRun, targets: results },
        warnings: [...warningSet],
      };
    }

    const staged = await stageVersion(
      root,
      dryRun,
      !!args["allow-formatter"],
      undefined,
      true,
      hasExplicitTarget ? { group: args.group, package: args.package } : undefined,
      loaded,
    );
    const { files, paths, plan, target, warnings } = staged;
    const branch =
      args.branch ?? (target ? targetBranch("deltra/release", target) : "deltra/release");
    const title = targetTitle(target);
    let url;
    let body;
    const summary = describePlan(plan);
    if (paths.length) {
      body = renderPrBody(staged, base, branch);
      if (!dryRun) {
        const provider = createProvider(root, providerConfig);
        provider.validatePull?.();
        releaseBranch(root, base, branch, files, title, remote);
        url = await provider.pull(base, branch, body, title);
      }
    }
    return {
      message: [summary, url].filter(Boolean).join("\n"),
      data: {
        ...plan,
        base,
        branch,
        ...(target ? { title, target: { kind: target.kind, name: target.name } } : {}),
        dryRun,
        paths,
        url,
        body,
      },
      warnings,
    };
  },
);
