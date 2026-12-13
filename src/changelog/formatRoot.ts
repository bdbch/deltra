import type { Release } from "./formatPackage.js";
import { formatPackage } from "./formatPackage.js";
export function formatRoot(releases: Release[]) {
  return releases
    .map((r) => "### " + r.name + " " + r.newVersion + "\n\n" + formatPackage(r))
    .join("\n\n");
}
