import { createRequire } from "node:module";
import { join, isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Prepared } from "../execution/prepare.js";
import type { Formatter } from "./formatter.js";

export const allowFormatter = {
  type: "boolean",
  description: "Run the trusted formatter configured in deltra.yaml.",
} as const;

export async function loadFormatter(
  { project, plan }: Prepared,
  dryRun: boolean,
  allowed: boolean,
  includeReleasePr = false,
): Promise<Formatter> {
  const spec = project.config.formatter;
  const hasWork =
    plan.releases.length > 0 ||
    (includeReleasePr &&
      (plan.edits.length > 0 || plan.consumed.length > 0 || plan.partial.length > 0));
  if (!spec || !hasWork) return {};
  if (dryRun) {
    project.warnings.push("Skipped the custom formatter in dry-run mode.");
    return {};
  }
  if (!allowed) throw new Error("Review " + spec + " and pass --allow-formatter to run it.");
  const path =
    spec.startsWith(".") || isAbsolute(spec)
      ? resolve(project.root, spec)
      : createRequire(join(project.root, "package.json")).resolve(spec);
  let url = pathToFileURL(path).href;
  // Bundle project imports before loading them in a standalone executable.
  if (typeof Bun !== "undefined") {
    const build = await Bun.build({ entrypoints: [path], target: "bun", format: "esm" });
    const output = build.outputs[0];
    if (!output) throw new Error("Cannot bundle " + spec);
    url =
      "data:text/javascript;base64," + Buffer.from(await output.arrayBuffer()).toString("base64");
  }
  const module = await import(url);
  const formatter = module.default ?? module;
  if (
    typeof formatter?.formatPackage !== "function" &&
    typeof formatter?.formatRoot !== "function" &&
    typeof formatter?.formatReleasePr !== "function"
  )
    throw new Error("Expected formatPackage, formatRoot or formatReleasePr in " + spec);
  return formatter;
}
