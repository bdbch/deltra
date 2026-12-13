import { z } from "zod";
import { stringify } from "yaml";
const names = z.array(z.string());
const settings = z.looseObject({
  changedFilePatterns: names.optional(),
  ignore: names.optional(),
  fixed: z.array(names).optional(),
  linked: z.array(names).optional(),
});
export function convertConfig(source: string, tool: string, warnings: string[]) {
  const input = settings.parse(JSON.parse(source));
  const groups: Record<string, { packages: string[]; versioning: string }> = {};
  for (const versioning of ["fixed", "linked"] as const) {
    input[versioning]?.forEach((packages, index) => {
      groups[versioning + "-" + (index + 1)] = { packages, versioning };
    });
  }
  const config: Record<string, unknown> = {};
  if (Object.keys(groups).length) config.groups = groups;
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
