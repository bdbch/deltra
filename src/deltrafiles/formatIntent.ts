import { stringify } from "yaml";
import type { Bump } from "./parseIntent.js";

/** Serialize remaining entries of a partially consumed deltrafile. */
export function formatIntent(changes: Record<string, Bump>, summary: string, source?: string) {
  const ordered = Object.fromEntries(
    Object.keys(changes)
      .sort()
      .map((name) => [name, changes[name]!]),
  );
  const frontmatter = Object.keys(ordered).length ? stringify(ordered) : "";
  const text = "---\n" + frontmatter + "---\n" + (summary ? "\n" + summary + "\n" : "");
  return source?.includes("\r\n") ? text.replaceAll("\n", "\r\n") : text;
}
