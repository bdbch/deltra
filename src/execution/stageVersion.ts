import { loadFormatter } from "../changelog/loadFormatter.js";
import { prepare } from "./prepare.js";
import { versionFiles } from "./versionFiles.js";

/** Stage the same project edits for local releases and release PRs. */
export async function stageVersion(
  root: string,
  dryRun: boolean,
  allowFormatter: boolean,
  snapshot?: string,
) {
  const prepared = prepare(root, snapshot);
  const formatter = snapshot ? {} : await loadFormatter(prepared, dryRun, allowFormatter);
  const date = new Date().toISOString().slice(0, 10);
  const { files, lock } = versionFiles(prepared, date, dryRun, formatter);
  const paths = files.paths;
  if (dryRun && lock) paths.push(lock);
  return { files, paths, plan: prepared.plan, warnings: prepared.project.warnings };
}
