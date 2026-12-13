import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Allow pnpm workspaces without a root package. */
export function validateProjectRoot(root: string): void {
  const path = join(root, "package.json");
  const manifest = statSync(path, { throwIfNoEntry: false });
  if (!manifest) {
    if (statSync(join(root, "pnpm-workspace.yaml"), { throwIfNoEntry: false })?.isFile()) return;
    throw new Error("Run deltra init in a directory with package.json or pnpm-workspace.yaml.");
  }
  if (!manifest.isFile()) throw new Error("Expected package.json to be a file.");

  const content = readFileSync(path, "utf8");
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    throw new Error("Invalid JSON in package.json.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Expected a JSON object in package.json.");
  }
}
