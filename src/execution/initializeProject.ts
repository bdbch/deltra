import { lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { validateProjectRoot } from "../ecosystems/javascript/validateProjectRoot.js";

/** Return the missing project paths. A dry run performs all checks without creating them. */
export function initializeProject(root: string, dryRun: boolean): string[] {
  validateProjectRoot(root);

  const configPath = join(root, "deltra.yaml");
  const directoryPath = join(root, ".deltra");
  const config = lstatSync(configPath, { throwIfNoEntry: false });
  const directory = lstatSync(directoryPath, { throwIfNoEntry: false });
  if (config && !config.isFile()) throw new Error("Expected deltra.yaml to be a regular file.");
  if (directory && !directory.isDirectory()) throw new Error("Expected .deltra to be a directory.");

  const changes = [];
  if (!config) changes.push("deltra.yaml");
  if (!directory) changes.push(".deltra/");
  if (dryRun) return changes;

  if (!directory) mkdirSync(directoryPath);
  if (!config)
    writeFileSync(configPath, 'groups:\n  default:\n    packages: ["**"]\n', { flag: "wx" });
  return changes;
}
