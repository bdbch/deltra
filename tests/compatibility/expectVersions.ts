import { expect } from "bun:test";
import type { planReleases } from "./planReleases.js";

/** Check the complete release list, including duplicate or unexpected packages. */
export function expectVersions(
  plans: ReturnType<typeof planReleases>,
  changesets: Record<string, string>,
  bumpy = changesets,
) {
  const expected = { changesets, bumpy };
  for (const tool of ["changesets", "bumpy"] as const) {
    const versions = plans[tool].releases.map(({ name, newVersion }) => [name, newVersion]);
    expect(versions, tool).toHaveLength(Object.keys(expected[tool]).length);
    expect(Object.fromEntries(versions), tool).toEqual(expected[tool]);
  }
}
