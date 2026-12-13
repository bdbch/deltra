import { z } from "zod";
import { configSchema } from "../config/configSchema.js";
import { readProject } from "../ecosystems/javascript/readProject.js";
import { readIntents } from "../deltrafiles/readIntents.js";
import { changedPackages } from "../git/changedPackages.js";
import { action } from "./action.js";
export const check = action(
  "check",
  "Validate packages, configuration and Deltrafiles.",
  {
    schema: { type: "boolean", description: "Print the JSON Schema for deltra.yaml." },
    since: { type: "string", description: "Require coverage for changes since this Git ref." },
  },
  (root, args) => {
    if (args.schema) {
      if (args.since !== undefined || args.json) throw new Error("Use --schema on its own.");
      return {
        message: JSON.stringify(z.toJSONSchema(configSchema, { io: "input" }), null, 2),
        data: {},
      };
    }
    const project = readProject(root);
    const intents = readIntents(project);
    if (args.since !== undefined) {
      const { added, modified, packages } = changedPackages(project, args.since);
      const covered = new Set<string>();
      let waived = false;
      for (const intent of intents) {
        const path = ".deltra/" + intent.id;
        if (!modified.has(path)) continue;
        const names = Object.keys(intent.changes);
        if (!names.length && added.has(path)) waived = true;
        for (const name of names) covered.add(name);
      }
      const missing = packages.filter((p) => !covered.has(p));
      if (!waived && missing.length)
        throw new Error("Missing Deltrafiles for " + missing.join(", ") + ". Run deltra add.");
    }
    return {
      message:
        "Checked " +
        project.packages.length +
        " package(s) and " +
        intents.length +
        " Deltrafile(s).",
      data: { valid: true },
      warnings: project.warnings,
    };
  },
);
