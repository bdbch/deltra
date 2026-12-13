import { defineCommand } from "citty";
import { parseArgs } from "node:util";

export const preview = { type: "boolean", description: "Preview without making changes." } as const;
type Flag = { type: "boolean" | "string"; description: string };
type Options<T> = { [K in keyof T]?: T[K] extends { type: "boolean" } ? boolean : string } & {
  json?: boolean;
  verbose?: boolean;
  "no-color"?: boolean;
};
type Output = { message: string; data: Record<string, unknown>; warnings?: string[] };

/** Keep CLI output and failures consistent across commands. */
export function action<T extends Record<string, Flag>>(
  name: string,
  description: string,
  options: T,
  execute: (root: string, args: Options<T>) => Output | Promise<Output>,
) {
  const flags = {
    ...options,
    json: { type: "boolean", description: "Print JSON." },
    verbose: { type: "boolean", description: "Show extra details." },
    "no-color": { type: "boolean", description: "Disable colors." },
  } as const;
  return defineCommand({
    meta: { name, description },
    args: flags,
    async run({ rawArgs }) {
      const header = { schemaVersion: 1, command: name };
      try {
        const { values, tokens } = parseArgs({ args: rawArgs, options: flags, tokens: true });
        const seen = new Set<string>();
        for (const token of tokens) {
          if (token.kind !== "option") continue;
          if (seen.has(token.name)) throw new Error("Duplicate option --" + token.name + ".");
          seen.add(token.name);
        }
        const args = values as Options<T>;
        const { message, data, warnings } = await execute(process.cwd(), args);
        if (args.json)
          console.log(
            JSON.stringify({
              ...header,
              ...data,
              warnings: warnings?.length ? warnings : undefined,
            }),
          );
        else {
          if (warnings?.length) console.error(warnings.join("\n"));
          console.log(message);
          if (args.verbose) console.error(JSON.stringify(data, null, 2));
        }
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        if (rawArgs.includes("--json"))
          console.log(
            JSON.stringify({ ...header, valid: name === "check" ? false : undefined, error }),
          );
        else console.error(error);
        process.exitCode = 1;
      }
    },
  });
}
