import { parseDocument, isScalar } from "yaml";
import { z } from "zod";
export const bump = z.enum(["patch", "minor", "major"]);
export type Bump = z.infer<typeof bump>;
export type Intent = { id: string; changes: Record<string, Bump>; summary: string };
const mapping = z.record(z.string().min(1), bump);
export function parseIntent(id: string, source: string, names: Set<string>): Intent {
  const match = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)([\s\S]*)/m.exec(
    source.replace(/^\uFEFF/, ""),
  );
  if (!match || match.index !== 0)
    throw new Error(id + " needs YAML frontmatter between two --- lines.");
  const doc = parseDocument(match[1]!, { stringKeys: true });
  const issue = doc.errors[0] ?? doc.warnings[0];
  if (issue) throw new Error(id + ": " + issue.message);
  const empty =
    doc.contents === null ||
    (isScalar(doc.contents) && doc.contents.source === "" && doc.contents.value === null);
  const result = mapping.safeParse(empty ? {} : doc.toJS());
  if (!result.success)
    throw new Error(id + ": expected package names mapped to patch, minor or major.");
  for (const name of Object.keys(result.data))
    if (!names.has(name)) throw new Error(id + ": unknown package " + name);
  const summary = match[2]!.trim();
  if (Object.keys(result.data).length && !summary)
    throw new Error(id + " needs a release summary.");
  return { id, changes: result.data, summary };
}
