import { defineCommand } from "citty";
import { initializeProject } from "../execution/initializeProject.js";

const flags = {
  "dry-run": { type: "boolean", description: "Preview changes without writing files." },
  json: { type: "boolean", description: "Print the result as JSON." },
} as const;

export const init = defineCommand({
  meta: { name: "init", description: "Set up Deltra in the current project." },
  args: flags,
  run({ args, rawArgs }) {
    const dryRun = args["dry-run"] ?? false;
    const result = { schemaVersion: 1, command: "init", dryRun };
    try {
      const unknown = rawArgs.find(
        (arg) => !arg.startsWith("--") || !Object.hasOwn(flags, arg.slice(2)),
      );
      if (unknown !== undefined) {
        throw new Error(`Unexpected argument '${unknown}'. Run deltra init --help.`);
      }

      const changes = initializeProject(process.cwd(), dryRun);
      if (args.json) {
        console.log(JSON.stringify({ ...result, changes }));
        return;
      }
      if (!changes.length) {
        console.log("Deltra is already initialized.");
        return;
      }
      console.log(`${dryRun ? "Would create" : "Created"} ${changes.join(" and ")}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (args.json) console.log(JSON.stringify({ ...result, error: message }));
      else console.error(message);
      process.exitCode = 1;
    }
  },
});
