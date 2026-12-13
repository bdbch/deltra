import { snapshotLabel } from "../core/snapshotLabel.js";
import { withPublishLock } from "../publish/withPublishLock.js";
import { planTags } from "../git/planTags.js";
import { git } from "../git/git.js";
import { github } from "../providers/github.js";
import { action, preview } from "./action.js";
import { publish } from "../publish/publish.js";
import { nativeRegistry } from "../publish/registry.js";
import { readProject } from "../ecosystems/javascript/readProject.js";

export const publishCommand = action(
  "publish",
  "Publish missing public versions.",
  {
    "dry-run": preview,
    snapshot: { type: "string", description: "Require a snapshot built with this label." },
    "git-tags": { type: "boolean", description: "Push package tags to origin." },
    github: { type: "boolean", description: "Push tags and reconcile GitHub releases." },
    tag: { type: "string", description: "Override the registry dist-tag." },
    concurrency: { type: "string", description: "Parallel packages per batch (default 4)." },
  },
  async (root, args) => {
    const dryRun = !!args["dry-run"];
    const execute = async () => {
      const project = readProject(root);
      if (
        args.snapshot !== undefined &&
        !project.packages.some((p) => p.publishable && snapshotLabel(p.version) === args.snapshot)
      )
        throw new Error("No publishable snapshot matches this label.");
      if (
        (args.github || args["git-tags"]) &&
        project.packages.some((p) => snapshotLabel(p.version))
      )
        throw new Error("Publish snapshots without Git tags or GitHub releases.");
      const metadata =
        args.github || args["git-tags"] ? planTags(project, !!args.github) : undefined;
      const provider = !dryRun && metadata?.releases.length ? github(root) : undefined;
      const packages = await publish(
        project,
        nativeRegistry(project),
        dryRun,
        Number(args.concurrency ?? 4),
        args.tag,
      );
      if (metadata && !dryRun) {
        if (metadata.tags.length)
          git(
            root,
            "push",
            "--atomic",
            "origin",
            ...metadata.tags.map((tag) => metadata.sha + ":refs/tags/" + tag),
          );
        for (const release of metadata.releases)
          await provider!.release(release.tag, release.body, release.pre, metadata.sha);
      }
      const summary = packages
        .map((p) => p.action + " " + p.name + "@" + p.version + " (" + p.tag + ")")
        .join("\n");
      return {
        message:
          (dryRun ? "Preview\n" : "") +
          (summary || "No public packages.") +
          (metadata
            ? "\nTags: " +
              metadata.tags.join(", ") +
              "\nReleases: " +
              metadata.releases.map((r) => r.tag).join(", ")
            : ""),
        data: { dryRun, packages, ...metadata },
        warnings: project.warnings,
      };
    };
    return dryRun ? execute() : withPublishLock(root, execute);
  },
);
