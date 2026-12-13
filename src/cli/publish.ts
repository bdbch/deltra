import { action, preview } from "./action.js";
import { publish } from "../publish/publish.js";
import { nativeRegistry } from "../publish/registry.js";
import { readProject } from "../ecosystems/javascript/readProject.js";

export const publishCommand = action(
  "publish",
  "Publish missing public versions.",
  {
    "dry-run": preview,
    tag: { type: "string", description: "Override the registry dist-tag." },
    concurrency: { type: "string", description: "Parallel packages per batch (default 4)." },
  },
  async (root, args) => {
    const project = readProject(root);
    const dryRun = !!args["dry-run"];
    const packages = await publish(
      project,
      nativeRegistry(project),
      dryRun,
      Number(args.concurrency ?? 4),
      args.tag,
    );
    const summary = packages
      .map((p) => p.action + " " + p.name + "@" + p.version + " (" + p.tag + ")")
      .join("\n");
    return {
      message: (dryRun ? "Preview\n" : "") + (summary || "No public packages."),
      data: { dryRun, packages },
      warnings: project.warnings,
    };
  },
);
