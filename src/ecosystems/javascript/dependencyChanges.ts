import type { Lifecycle } from "../../core/lifecycle.js";
import { prerelease, satisfies, validRange } from "semver";
import { sections } from "./readProject.js";
import type { Package, Section } from "./readProject.js";
import type { Update } from "../../core/resolveTargets.js";

export function dependencyChanges(
  pkg: Package,
  versions: Map<string, string>,
  byName: Map<string, Package>,
  state: Record<string, Lifecycle> = {},
) {
  const edits: Update<Section>[] = [];
  for (const section of sections) {
    for (const [name, from] of Object.entries(pkg.data[section] ?? {})) {
      const version = versions.get(name);
      const dep = byName.get(name);
      if (!version || !dep) continue;
      const workspace = from.startsWith("workspace:");
      const raw = workspace ? from.slice(10) : from;
      const shorthand = workspace && ["*", "^", "~"].includes(raw);
      const baseline =
        !pkg.channel && !prerelease(version) ? (state[name]?.baseline ?? dep.version) : dep.version;
      const range = shorthand ? (raw === "*" ? "" : raw) + baseline : raw;
      if (!validRange(range))
        throw new Error(pkg.name + " has an unsupported internal range for " + name + ": " + from);
      const compatible = satisfies(version, range);
      if (!compatible && prerelease(version) && !pkg.channel) {
        if (!shorthand && satisfies(dep.version, range) && !prerelease(dep.version)) continue;
        if (!shorthand && prerelease(dep.version) && !range.includes("-")) continue;
        if (shorthand && !versions.has(pkg.name)) continue;
        throw new Error(
          pkg.name +
            " requires " +
            name +
            " " +
            from +
            " and cannot adopt " +
            version +
            " on stable.",
        );
      }
      if (compatible && pkg.updates !== "always") continue;
      const prefix = raw.startsWith("^") ? "^" : raw.startsWith("~") ? "~" : "";
      const to =
        compatible || shorthand ? from : (workspace ? "workspace:" : "") + prefix + version;
      if (section === "devDependencies" && from === to) continue;
      const major =
        section === "peerDependencies" &&
        !compatible &&
        Number(version.split(".")[0]) > Number(baseline.split(".")[0]);
      edits.push({
        name,
        section,
        from,
        to,
        version,
        type: section === "devDependencies" ? undefined : major ? "major" : "patch",
      });
    }
  }
  return edits;
}
