import { test, expect } from "bun:test";
import { project } from "../project.js";
import { prepare } from "../../src/execution/prepare.js";
import { planReleases } from "./planReleases.js";
import type { Bump } from "../../src/deltrafiles/parseIntent.js";

type Manifest = Parameters<typeof planReleases>[0][number];
type Strategy = "independent" | "fixed" | "linked";
function compare(
  manifests: Manifest[],
  changes: Record<string, Bump>,
  strategy: Strategy = "independent",
) {
  const members = manifests.map((m) => m.name);
  const refs = planReleases(
    manifests,
    [
      {
        id: "change",
        summary: "API",
        releases: Object.entries(changes).map(([name, type]) => ({ name, type })),
      },
    ],
    strategy === "independent" ? {} : { [strategy]: [members] },
  );
  const { root } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    ...Object.fromEntries(manifests.map((m) => ["packages/" + m.name + "/package.json", m])),
    "deltra.yaml": { groups: { all: { versioning: strategy, packages: members } } },
    ".deltra/api.md": "---\n" + JSON.stringify(changes) + "\n---\nAPI",
  });
  function versions(
    releases: { name: string; newVersion?: string | undefined; oldVersion?: string | undefined }[],
  ) {
    return Object.fromEntries(
      releases
        .filter((r) => r.newVersion && r.newVersion !== r.oldVersion)
        .map((r) => [r.name, r.newVersion]),
    );
  }
  return {
    deltra: versions(prepare(root).plan.releases),
    changesets: versions(refs.changesets.releases),
    bumpy: versions(refs.bumpy.releases),
  };
}

test.each(["independent", "linked", "fixed"] as const)(
  "compare %s across all three planners",
  (strategy) => {
    const { deltra, changesets, bumpy } = compare(
      [
        { name: "core", version: "1.2.3" },
        { name: "web", version: "1.4.0" },
        { name: "ui", version: "2.0.0" },
      ],
      { core: "patch", web: "minor" },
      strategy,
    );
    expect(deltra).toEqual(changesets);
    if (strategy === "linked") expect(bumpy).toEqual({ core: "1.3.0", web: "1.5.0" });
    else expect(deltra).toEqual(bumpy);
  },
);

test.each([
  ["dependencies", "^2.0.0", "minor"],
  ["dependencies", "^2.0.0", "major"],
  ["dependencies", "workspace:*", "patch"],
  ["dependencies", "workspace:^", "major"],
  ["dependencies", "workspace:~", "minor"],
  ["dependencies", "workspace:^2.0.0", "major"],
  ["peerDependencies", "^2.0.0", "major"],
  ["devDependencies", "^2.0.0", "major"],
  ["optionalDependencies", "^2.0.0", "major"],
  ["dependencies", "^1.0.0 || ^2.0.0", "minor"],
  ["dependencies", "^0.2.0", "minor"],
] as const)("compare %s %s after %s", (section, spec, type) => {
  const { deltra, changesets, bumpy } = compare(
    [
      { name: "core", version: spec === "^0.2.0" ? "0.2.0" : "2.0.0" },
      { name: "web", version: "1.0.0", [section]: { core: spec } },
    ],
    { core: type },
  );
  if (section === "peerDependencies") expect(changesets.web).toBe("1.0.1");
  else expect(deltra).toEqual(changesets);
  if (spec === "workspace:*") expect(bumpy.web).toBeUndefined();
  else expect(deltra).toEqual(bumpy);
});
