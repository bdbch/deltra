import { join } from "node:path";
import { readdirSync, readFileSync, lstatSync } from "node:fs";
import type { Project } from "../ecosystems/javascript/readProject.js";
import { parseIntent } from "./parseIntent.js";
export function readIntents(project: Project) {
  const dir = join(project.root, ".deltra");
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) return [];
  if (!stat.isDirectory()) throw new Error("Expected .deltra to be a directory.");
  const names = new Set(project.packages.map((p) => p.name));
  return readdirSync(dir)
    .filter((id) => id.endsWith(".md"))
    .sort()
    .map((id) => {
      const path = join(dir, id);
      if (!lstatSync(path).isFile()) throw new Error("Expected a regular file: " + id);
      const source = readFileSync(path, "utf8");
      return { ...parseIntent(id, source, names), source };
    });
}
