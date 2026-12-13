import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { autocompleteMultiselect, select, text, isCancel } from "@clack/prompts";
import { readProject } from "../ecosystems/javascript/readProject.js";
import { readIntents } from "../deltrafiles/readIntents.js";
import { bump } from "../deltrafiles/parseIntent.js";
import { changedPackages } from "../git/changedPackages.js";
import { action, preview } from "./action.js";

export const add = action(
  "add",
  "Record a release in a Markdown file.",
  {
    package: { type: "string", description: "Comma-separated package names." },
    group: { type: "string", description: "Select a release group." },
    bump: { type: "string", description: "patch, minor or major." },
    summary: { type: "string", description: "Describe the change." },
    since: { type: "string", description: "Preselect packages changed since this ref." },
    empty: { type: "boolean", description: "Record a change that needs no release." },
    "dry-run": preview,
  },
  async (root, args) => {
    const project = readProject(root);
    readIntents(project);
    const interactive = process.stdin.isTTY && !process.env.CI && !args.json;
    let summary = args.summary?.trim() ?? "";
    let content = "---\n---\n";
    if (args.empty) {
      if (args.package || args.group || args.bump || args.since)
        throw new Error("--empty cannot select packages or a bump.");
    } else {
      const names = project.packages.map((p) => p.name);
      const groups = project.config.groups.map((g) => g.name);
      const selection = new Set(args.package?.split(",").map((s) => s.trim()) ?? []);
      const changed = args.since !== undefined ? changedPackages(project, args.since).packages : [];
      const selectedGroups = args.group ? [args.group] : [];
      if (!selection.size && !args.group) {
        if (interactive && names.length > 1) {
          const choices = await autocompleteMultiselect({
            message: "Which packages need a release?",
            options: [
              ...names.map((value) => ({ value })),
              ...groups.map((g) => ({ value: "group:" + g, label: "Group: " + g })),
            ],
            initialValues: changed,
            required: true,
          });
          if (isCancel(choices)) throw new Error("Cancelled.");
          for (const item of choices)
            if (item.startsWith("group:")) selectedGroups.push(item.slice(6));
            else selection.add(item);
        } else if (args.since) for (const name of changed) selection.add(name);
        else if (names.length === 1) selection.add(names[0]!);
      }
      for (const group of selectedGroups) {
        if (!groups.includes(group)) throw new Error("Unknown group: " + group);
        for (const pkg of project.packages) if (pkg.group?.name === group) selection.add(pkg.name);
      }
      if (!selection.size) throw new Error("Select packages with --package, --group or --since.");
      for (const name of selection)
        if (!names.includes(name)) throw new Error("Unknown package: " + name);
      const type =
        args.bump ??
        (interactive
          ? await select({
              message: "Release type",
              options: bump.options.map((value) => ({ value })),
            })
          : undefined);
      if (!bump.safeParse(type).success) throw new Error("Choose --bump patch, minor or major.");
      if (!summary && interactive) {
        const response = await text({ message: "What changed?" });
        if (isCancel(response)) throw new Error("Cancelled.");
        summary = response.trim();
      }
      if (!summary) throw new Error("Provide a release summary with --summary.");
      content =
        "---\n" +
        stringify(Object.fromEntries([...selection].sort().map((n) => [n, type]))) +
        "---\n";
    }
    if (summary) content += "\n" + summary + "\n";
    const slug = summary
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 48)
      .replace(/^-|-$/g, "");
    const path = ".deltra/" + (slug || "empty") + "-" + randomUUID().slice(0, 8) + ".md";
    const dryRun = !!args["dry-run"];
    if (!dryRun) {
      mkdirSync(join(root, ".deltra"), { recursive: true });
      writeFileSync(join(root, path), content, { flag: "wx" });
    }
    return {
      message: dryRun ? "Would create " + path + "\n" + content : "Created " + path,
      data: { path, content, dryRun },
      warnings: project.warnings,
    };
  },
);
