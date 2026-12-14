import { snapshotLabel } from "../core/snapshotLabel.js";
import { publishDependencies } from "../ecosystems/javascript/publishDependencies.js";
import { readConfig } from "../config/readConfig.js";
import { planningPackages } from "../ecosystems/javascript/planningPackages.js";
import { readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { readProject } from "../ecosystems/javascript/readProject.js";
import { readIntents } from "../deltrafiles/readIntents.js";
import { stateSchema } from "../core/lifecycle.js";
import { plan } from "../core/plan.js";
import { resolveReleaseTarget, type ReleaseTarget, type TargetSelector } from "./targets.js";

export const PRERELEASE_STATE_PATH = ".deltra/prerelease.json";
// TODO: Remove legacy .deltra/state.json fallback in a future version.
const LEGACY_STATE_PATH = ".deltra/state.json";

export type ProjectSnapshot = ReturnType<typeof readSnapshot>;
export function readSnapshot(root: string) {
  const configPath = join(root, "deltra.yaml");
  const configSource = lstatSync(configPath, { throwIfNoEntry: false })?.isFile()
    ? readFileSync(configPath, "utf8")
    : undefined;
  const project = readProject(root, readConfig(root, configSource ?? ""));
  const intents = readIntents(project);
  const primaryPath = join(root, PRERELEASE_STATE_PATH);
  const legacyPath = join(root, LEGACY_STATE_PATH);
  const primaryStat = lstatSync(primaryPath, { throwIfNoEntry: false });
  const legacyStat = lstatSync(legacyPath, { throwIfNoEntry: false });
  if (primaryStat && !primaryStat.isFile())
    throw new Error(`Expected ${PRERELEASE_STATE_PATH} to be a file.`);
  if (legacyStat && !legacyStat.isFile())
    throw new Error(`Expected ${LEGACY_STATE_PATH} to be a file.`);
  if (primaryStat && legacyStat)
    throw new Error(
      `Found both ${PRERELEASE_STATE_PATH} and legacy ${LEGACY_STATE_PATH}. Remove ${LEGACY_STATE_PATH} before continuing.`,
    );
  const statePath = legacyStat ? LEGACY_STATE_PATH : PRERELEASE_STATE_PATH;
  const stateSource = primaryStat
    ? readFileSync(primaryPath, "utf8")
    : legacyStat
      ? readFileSync(legacyPath, "utf8")
      : undefined;
  let state;
  try {
    state = stateSource === undefined ? {} : stateSchema.parse(JSON.parse(stateSource)).packages;
  } catch {
    throw new Error(
      `Invalid ${statePath}. Restore the state from the last successful version commit.`,
    );
  }
  return { project, intents, state, statePath, stateSource, configSource };
}

export type Prepared = ReturnType<typeof prepare>;
export function prepare(
  root: string,
  snapshot?: string,
  selection?: ReleaseTarget | TargetSelector,
  loaded?: ProjectSnapshot,
  includeEmptyIntents = false,
) {
  const { project, intents, state, statePath, stateSource, configSource } =
    loaded ?? readSnapshot(root);
  const target =
    selection && "packages" in selection ? selection : resolveReleaseTarget(project, selection);
  const scope = target?.packages;
  if (project.packages.some((p) => snapshotLabel(p.version)))
    throw new Error("Use a fresh checkout after publishing a snapshot.");
  if (snapshot !== undefined) {
    if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(snapshot))
      throw new Error("Use a unique snapshot label such as pr-42-abc123.");
    if (project.packages.some((p) => p.version.includes("-")))
      throw new Error("Create snapshots from a stable checkout.");
  }
  const inputs = snapshot
    ? project.packages.map((p) => ({ ...p, channel: "snapshot." + snapshot }))
    : project.packages;
  const result = plan(planningPackages(inputs), intents, state, scope, includeEmptyIntents);
  if (snapshot) {
    if (
      !result.releases.some((r) => project.packages.some((p) => p.name === r.name && p.publishable))
    )
      throw new Error("No publishable changes for this snapshot.");
    result.consumed = [];
    result.partial = [];
    result.state.packages = state;
  }
  const consumedIds = new Set(result.consumed);
  const partialIds = new Set(result.partial);
  const packages = new Map(project.packages.map((p) => [p.name, p]));
  const versions = new Map(result.releases.map((r) => [r.name, r.newVersion]));
  for (const name of versions.keys()) publishDependencies(packages.get(name)!, packages, versions);
  return {
    project,
    target,
    snapshot,
    catalogChanges: project.catalogs?.changes(result),
    intents,
    consumedIntents: intents.filter((note) => consumedIds.has(note.id)),
    partialIntents: intents.filter((note) => partialIds.has(note.id)),
    statePath,
    stateSource,
    configSource,
    plan: result,
  };
}
