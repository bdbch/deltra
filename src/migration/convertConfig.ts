import { z } from "zod";
import picomatch from "picomatch";
import { stringify } from "yaml";
const names = z.array(z.string());
const settings = z.looseObject({
  changedFilePatterns: names.optional(),
  ignore: names.optional(),
  fixed: z.array(names).optional(),
  linked: z.array(names).optional(),
});
function matchesGroup(patterns: string[], name: string) {
  const includes = patterns.filter((pattern) => !pattern.startsWith("!"));
  if (!includes.some((pattern) => pattern === name || picomatch(pattern, { nonegate: true })(name)))
    return false;
  return !patterns
    .filter((pattern) => pattern.startsWith("!"))
    .some(
      (pattern) =>
        pattern.slice(1) === name || picomatch(pattern.slice(1), { nonegate: true })(name),
    );
}
export function convertConfig(
  source: string,
  tool: string,
  warnings: string[],
  packageNames: string[] = [],
) {
  const input = settings.parse(JSON.parse(source));
  const ignored = input.ignore ?? [];
  const isIgnored = (name: string) =>
    ignored.some((pattern) => pattern === name || picomatch(pattern, { nonegate: true })(name));
  const managedNames = packageNames.filter((name) => !isIgnored(name));
  const groups: Record<string, { packages: string[]; versioning: string }> = {};
  const assigned = new Set<string>();
  for (const versioning of ["fixed", "linked"] as const) {
    input[versioning]?.forEach((packages, index) => {
      const selected = packages.filter((pattern) => !ignored.includes(pattern.replace(/^!/, "")));
      if (!selected.some((pattern) => !pattern.startsWith("!"))) return;
      groups[versioning + "-" + (index + 1)] = { packages: selected, versioning };
      for (const name of managedNames) if (matchesGroup(selected, name)) assigned.add(name);
    });
  }
  const remaining = managedNames.filter((name) => !assigned.has(name));
  if (remaining.length || !Object.keys(groups).length) {
    groups["independent-1"] = {
      packages: remaining.length ? remaining : ["**"],
      versioning: "independent",
    };
  }
  const config: Record<string, unknown> = {};
  config.groups = groups;
  if (input.changedFilePatterns?.length) config.changedFilePatterns = input.changedFilePatterns;
  if (input.ignore?.length) config.ignore = input.ignore;
  for (const key of Object.keys(input)) {
    if (["$schema", "fixed", "linked", "ignore", "changedFilePatterns"].includes(key)) continue;
    if (tool === "bumpy" && key === "updateInternalDependencies") {
      if (input[key] === "out-of-range") continue;
      if (input[key] === "patch") {
        config.dependencyUpdates = "always";
        warnings.push(
          "Mapped updateInternalDependencies to always. Review peer and optional dependencies.",
        );
        continue;
      }
    }
    warnings.push("Setting requires manual review: " + key);
  }
  if (tool === "bumpy" && input.linked?.length)
    warnings.push("Linked groups share a target version in Deltra.");
  return stringify(config);
}
