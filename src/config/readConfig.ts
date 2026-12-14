import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isScalar, parseDocument } from "yaml";
import { normalizeProviderConfig } from "../providers/index.js";
import { configSchema } from "./configSchema.js";

/** Resolve group overrides while preserving an explicit null channel for stable releases. */
export function readConfig(root: string, source?: string) {
  const path = join(root, "deltra.yaml");
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (file && !file.isFile()) throw new Error("Expected deltra.yaml to be a regular file.");

  const document = parseDocument(source ?? (file ? readFileSync(path, "utf8") : ""), {
    stringKeys: true,
  });
  const issue = document.errors[0] ?? document.warnings[0];
  if (issue) throw new Error(`deltra.yaml: ${issue.message}`);

  const node = document.contents;
  const empty = node === null || (isScalar(node) && node.value === null && node.source === "");
  const result = configSchema.safeParse(empty ? {} : document.toJS());
  if (!result.success) {
    const errors = result.error.issues.map(({ path, message }) =>
      ["deltra.yaml", path.join("."), message].filter(Boolean).join(": "),
    );
    throw new Error(errors.join("\n"));
  }

  const config = result.data;
  const provider = normalizeProviderConfig(config.provider);
  const prerelease = config.prerelease ?? null;
  const dependencyUpdates = config.dependencyUpdates ?? "out-of-range";
  const groups = Object.entries(config.groups).map(([name, group]) => ({
    ...group,
    name,
    prerelease: group.prerelease === undefined ? prerelease : group.prerelease,
    dependencyUpdates: group.dependencyUpdates ?? dependencyUpdates,
    publish: group.publish ?? config.publish,
    releases: {
      tag: group.releases?.tag ?? config.releases?.groupTag,
      makeLatest: group.releases?.makeLatest ?? config.releases?.makeLatest,
    },
  }));
  return { ...config, provider, prerelease, dependencyUpdates, groups };
}
