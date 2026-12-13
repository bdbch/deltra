import type { Plan } from "../../core/plan.js";
import { parseDocument } from "yaml";
import { FileSet } from "../../execution/fileSet.js";

/** Resolve catalog references while keeping the original manifest specifiers intact. */
export function catalog(root: string, tool: string) {
  const path =
    tool === "pnpm" ? "pnpm-workspace.yaml" : tool === "yarn" ? ".yarnrc.yml" : "package.json";
  const source = new FileSet(root).read(path)?.toString();
  const doc = parseDocument(source ?? "");
  if (doc.errors.length) throw new Error(path + ": " + doc.errors[0]!.message);
  function key(spec: string, name: string) {
    const group = spec.slice("catalog:".length);
    const keys = group && group !== "default" ? ["catalogs", group, name] : ["catalog", name];
    if (tool === "bun" && doc.hasIn(["workspaces", ...keys])) return ["workspaces", ...keys];
    return keys;
  }
  const references: {
    spec: string;
    name: string;
    owner: string;
    section: string;
    range: string;
  }[] = [];
  return {
    path,
    source,
    resolve(spec: string, name: string, owner: string, section: string) {
      const range = doc.getIn(key(spec, name));
      if (tool === "npm" || typeof range !== "string" || range.startsWith("catalog:"))
        throw new Error("Cannot resolve " + name + " " + spec + " in " + path);
      references.push({
        spec: spec === "catalog:default" ? "catalog:" : spec,
        name,
        owner,
        section,
        range,
      });
      return range;
    },
    changes(plan: Plan) {
      const edits = new Map(plan.edits.map((edit) => [edit.name, edit.updates]));
      const targets = new Map<string, Map<string, string>>();
      const changes = new Map<string, Map<string, string>>();
      for (const { spec, name, owner, section, range } of references) {
        const update = edits.get(owner)?.find((u) => u.section === section && u.name === name);
        const target = update?.to ?? range;
        const deps = targets.get(spec) ?? new Map<string, string>();
        if (deps.has(name) && deps.get(name) !== target)
          throw new Error(
            "Conflicting ranges for " +
              name +
              " in " +
              spec +
              ". Use separate catalogs for packages on different channels.",
          );
        deps.set(name, target);
        targets.set(spec, deps);
        if (update) {
          const next = changes.get(spec) ?? new Map<string, string>();
          next.set(name, target);
          changes.set(spec, next);
        }
      }
      return changes;
    },
    stage(files: FileSet, changes: Map<string, Map<string, string>>) {
      if (!changes.size) return;
      if (files.read(path)?.toString() !== source) throw new Error("Catalog changed: " + path);
      const json = tool === "bun" ? JSON.parse(files.get(path)!.toString()) : undefined;
      for (const [spec, deps] of changes)
        for (const [name, value] of deps) {
          const keys = key(spec, name);
          if (json) {
            let current = json;
            for (const part of keys.slice(0, -1)) current = current[part];
            current[name] = value;
          } else doc.setIn(keys, value);
        }
      files.set(
        path,
        json
          ? JSON.stringify(json, null, source?.match(/\n([ \t]+)"/)?.[1] ?? 2) + "\n"
          : doc.toString(),
      );
    },
  };
}
