import { snapshotLabel } from "../core/snapshotLabel.js";
import { z } from "zod";
import { FileSet } from "./fileSet.js";
import { publishDependencies } from "../ecosystems/javascript/publishDependencies.js";
import { readConfig } from "../config/readConfig.js";
import { planningPackages } from "../ecosystems/javascript/planningPackages.js";
import { readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { readProject } from "../ecosystems/javascript/readProject.js";
import { readIntents } from "../deltrafiles/readIntents.js";
import { stateSchema } from "../core/lifecycle.js";
import { plan } from "../core/plan.js";

export type Prepared = ReturnType<typeof prepare>;
export function prepare(root: string, snapshot?: string) {
  const configPath = join(root, "deltra.yaml");
  const configSource = lstatSync(configPath, { throwIfNoEntry: false })?.isFile()
    ? readFileSync(configPath, "utf8")
    : undefined;
  const project = readProject(root, readConfig(root, configSource ?? ""));
  const intents = readIntents(project);
  const path = join(root, ".deltra/state.json");
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error("Expected .deltra/state.json to be a file.");
  const stateSource = stat ? readFileSync(path, "utf8") : undefined;
  let state;
  try {
    state = stateSource === undefined ? {} : stateSchema.parse(JSON.parse(stateSource)).packages;
  } catch {
    throw new Error(
      "Invalid .deltra/state.json. Restore the state from the last successful version commit.",
    );
  }
  const receiptSource = new FileSet(root).read(".deltra/released.json")?.toString();
  const released = new Set(z.array(z.string()).parse(JSON.parse(receiptSource ?? "[]")));
  for (const note of intents)
    if (released.has(note.id))
      throw new Error(
        note.id +
          " was already released. Remove the duplicate or give a new note a unique filename.",
      );
  for (const entry of Object.values(state)) for (const note of entry.entries) released.add(note.id);
  for (const note of intents) released.add(note.id);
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
  const result = plan(planningPackages(inputs), intents, state);
  if (snapshot) {
    if (
      !result.releases.some((r) => project.packages.some((p) => p.name === r.name && p.publishable))
    )
      throw new Error("No publishable changes for this snapshot.");
    result.consumed = [];
    result.state.packages = state;
  }
  const packages = new Map(project.packages.map((p) => [p.name, p]));
  const versions = new Map(result.releases.map((r) => [r.name, r.newVersion]));
  for (const name of versions.keys()) publishDependencies(packages.get(name)!, packages, versions);
  return {
    project,
    snapshot,
    catalogChanges: project.catalogs?.changes(result),
    intents,
    stateSource,
    configSource,
    receiptSource,
    released,
    plan: result,
  };
}
