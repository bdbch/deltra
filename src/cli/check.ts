import { defineCommand } from "citty";
import { z } from "zod";
import { configSchema } from "../config/configSchema.js";
import { readProject } from "../ecosystems/javascript/readProject.js";
import { validateFlags } from "./validateFlags.js";

const flags = {
  json: { type: "boolean", description: "Print the result as JSON." },
  schema: { type: "boolean", description: "Print the JSON Schema for deltra.yaml and exit." },
} as const;

export const check = defineCommand({
  meta: { name: "check", description: "Validate the project root and deltra.yaml." },
  args: flags,
  run({ args, rawArgs }) {
    const result = { schemaVersion: 1, command: "check" };
    try {
      validateFlags(result.command, flags, rawArgs);
      if (args.schema) {
        console.log(JSON.stringify(z.toJSONSchema(configSchema, { io: "input" }), null, 2));
        return;
      }
      const root = process.cwd();
      const { warnings } = readProject(root);
      if (warnings.length && !args.json) console.error(warnings.join("\n"));
      if (args.json)
        console.log(
          JSON.stringify({
            ...result,
            valid: true,
            warnings: warnings.length ? warnings : undefined,
          }),
        );
      else console.log("The project root and Deltra configuration are valid.");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (args.json) console.log(JSON.stringify({ ...result, valid: false, error: message }));
      else console.error(message);
      process.exitCode = 1;
    }
  },
});
