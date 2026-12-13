import { planningPackages } from "../ecosystems/javascript/planningPackages.js";
import { readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { readProject } from "../ecosystems/javascript/readProject.js";
import { readIntents } from "../deltrafiles/readIntents.js";
import { stateSchema } from "../core/lifecycle.js";
import { plan } from "../core/plan.js";

export type Prepared = ReturnType<typeof prepare>;
export function prepare(root: string) {
  const project = readProject(root);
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
  return {
    project,
    intents,
    stateSource,
    plan: plan(planningPackages(project.packages), intents, state),
  };
}
