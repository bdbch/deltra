import { loadFormatter } from "../changelog/loadFormatter.js";
import { prepare, type ProjectSnapshot } from "./prepare.js";
import type { ReleaseTarget, TargetSelector } from "./targets.js";
import { versionFiles } from "./versionFiles.js";

/** Stage the same project edits for local releases and release PRs. */
export async function stageVersion(
  root: string,
  dryRun: boolean,
  allowFormatter: boolean,
  snapshot?: string,
  includeReleasePr = false,
  selection?: ReleaseTarget | TargetSelector,
  loaded?: ProjectSnapshot,
  includeEmptyIntents = false,
) {
  const prepared = prepare(root, snapshot, selection, loaded, includeEmptyIntents);
  const formatter = snapshot
    ? {}
    : await loadFormatter(prepared, dryRun, allowFormatter, includeReleasePr);
  const date = new Date().toISOString().slice(0, 10);
  const { files, lock, changelogs } = versionFiles(prepared, date, dryRun, formatter);
  const paths = files.paths;
  if (dryRun && lock) paths.push(lock);
  return {
    files,
    paths,
    plan: prepared.plan,
    project: prepared.project,
    target: prepared.target,
    formatter,
    date,
    changelogs,
    warnings: prepared.project.warnings,
  };
}
