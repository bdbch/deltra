import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { isCancel, select } from "@clack/prompts";
import picomatch from "picomatch";
import { z } from "zod";
import { FileSet } from "../execution/fileSet.js";
import { convertConfig } from "./convertConfig.js";
import { readConfig } from "../config/readConfig.js";
import { readProject } from "../ecosystems/javascript/readProject.js";
import { parseIntent } from "../deltrafiles/parseIntent.js";
import { readIntents } from "../deltrafiles/readIntents.js";

export async function migrate(
  root: string,
  from: string | undefined,
  dryRun: boolean,
  interactive: boolean,
) {
  const tools = ["changeset", "bumpy"].filter((tool) =>
    lstatSync(join(root, "." + tool), { throwIfNoEntry: false })?.isDirectory(),
  );
  if (!tools.length) throw new Error("No .changeset or .bumpy directory found.");
  let tool = from === "changesets" ? "changeset" : from;
  if (!tool && tools.length === 1) tool = tools[0];
  if (!tool && interactive) {
    const choice = await select({
      message: "Which project should Deltra import?",
      options: tools.map((value) => ({ value })),
    });
    if (isCancel(choice)) throw new Error("Cancelled.");
    tool = choice;
  }
  if (!tool || !tools.includes(tool))
    throw new Error("Choose an existing source with --from changesets or --from bumpy.");
  const dir = "." + tool;
  const files = new FileSet(root);
  const warnings: string[] = [];
  const sourceConfig = dir + (tool === "bumpy" ? "/_config.json" : "/config.json");
  const sourceSettings = files.read(sourceConfig)?.toString() ?? "{}";
  const config = convertConfig(sourceSettings, tool, warnings);
  const current = files.read("deltra.yaml")?.toString();
  if (current === undefined) files.set("deltra.yaml", config);
  else if (current !== config)
    warnings.push("Keeping deltra.yaml. Review " + sourceConfig + " manually.");
  const project = readProject(root, readConfig(root, current ?? config));
  if (tool === "bumpy") {
    const settings = z
      .object({ packages: z.record(z.string(), z.unknown()).default({}) })
      .parse(JSON.parse(sourceSettings));
    const overrides = Object.entries(settings.packages);
    const blocked: string[] = [];
    for (const pkg of project.packages) {
      const options = [
        pkg.data.bumpy,
        ...overrides
          .filter(([pattern]) => picomatch.isMatch(pkg.name, pattern))
          .map(([, value]) => value),
      ];
      for (const value of options) {
        if (value === undefined) continue;
        const options = z.record(z.string(), z.unknown()).parse(value);
        if (pkg.publishable && (options.skipNpmPublish || options.publishCommand))
          blocked.push(pkg.name);
        warnings.push(
          "Review Bumpy settings for " + pkg.name + ": " + Object.keys(options).join(", "),
        );
      }
    }
    if (blocked.length)
      throw new Error(
        "Bumpy disables default npm publishing for " +
          [...new Set(blocked)].join(", ") +
          ". Add these packages to publish.exclude in deltra.yaml before migrating.",
      );
  }
  const names = new Set(project.packages.map((p) => p.name));
  readIntents(project);
  const receipt = ".deltra/" + tool + "-imports.json";
  const seen = new Map(
    Object.entries(
      z.record(z.string(), z.string()).parse(JSON.parse(files.read(receipt)?.toString() ?? "{}")),
    ),
  );
  const errors: string[] = [];
  let imported = 0;
  for (const id of readdirSync(join(root, dir)).sort()) {
    if (
      id === sourceConfig.split("/")[1] ||
      id.toLowerCase() === "readme.md" ||
      id === ".gitignore"
    )
      continue;
    if (!id.endsWith(".md")) {
      if (id === "pre.json" || lstatSync(join(root, dir, id)).isDirectory())
        errors.push(
          "Resolve active state or nested files in " + dir + "/" + id + " before migrating.",
        );
      else warnings.push("Skipped " + dir + "/" + id);
      continue;
    }
    const source = files.read(dir + "/" + id)!.toString();
    const digest = createHash("sha256").update(source).digest("hex");
    if (seen.get(id) === digest) continue;
    const target = ".deltra/" + tool + "-" + id;
    if (seen.has(id) || files.read(target)) {
      errors.push("Import conflict for " + dir + "/" + id);
      continue;
    }
    try {
      parseIntent(id, source, names);
    } catch (e) {
      errors.push(String(e));
      continue;
    }
    files.set(target, source);
    seen.set(id, digest);
    imported++;
  }
  if (errors.length) throw new Error([...errors, ...warnings].join("\n"));
  if (imported) files.set(receipt, JSON.stringify(Object.fromEntries(seen), null, 2) + "\n");
  if (!dryRun) files.apply();
  return {
    message: (dryRun ? "Would import " : "Imported ") + imported + " file(s) from " + dir + ".",
    data: {
      dryRun,
      source: dir,
      imported,
      paths: files.paths,
      config: current === undefined ? config : undefined,
    },
    warnings: [...project.warnings, ...warnings],
  };
}
