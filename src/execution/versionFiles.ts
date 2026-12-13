import type { Formatter, FormatContext } from "../changelog/formatter.js";
import { posix } from "node:path";
import { formatRoot } from "../changelog/formatRoot.js";
import { formatPackage } from "../changelog/formatPackage.js";
import { insertEntry } from "../changelog/insertEntry.js";
import { updateLock } from "../ecosystems/javascript/updateLock.js";
import { FileSet } from "./fileSet.js";
import type { Prepared } from "./prepare.js";

export function versionFiles(
  {
    project,
    snapshot,
    intents,
    plan,
    stateSource,
    configSource,
    receiptSource,
    released,
  }: Prepared,
  date: string,
  dryRun: boolean,
  formatter: Formatter = {},
) {
  const context: FormatContext = { schemaVersion: 1, date, releases: plan.releases };
  const files = new FileSet(project.root);
  if (files.read("deltra.yaml")?.toString() !== configSource)
    throw new Error("Configuration changed during planning.");
  const releases = new Map(plan.releases.map((r) => [r.name, r]));
  const edits = new Map(plan.edits.map((e) => [e.name, e.updates]));
  function changelog(path: string, heading: string, body: string) {
    if (typeof body !== "string" || !body.trim()) throw new Error("Expected Markdown for " + path);
    files.set(path, insertEntry(files.read(path)?.toString() ?? "", heading, body));
  }
  const catalogChanges = new Map<string, Map<string, string>>();
  for (const pkg of project.packages) {
    const path = posix.join(pkg.dir, "package.json");
    if (files.read(path)?.toString() !== pkg.source) throw new Error("Manifest changed: " + path);
    const release = releases.get(pkg.name);
    const updates = edits.get(pkg.name);
    if (!release && !updates) continue;
    const manifest: typeof pkg.data = JSON.parse(pkg.source);
    if (release) {
      manifest.version = release.newVersion;
      if (!snapshot && (pkg.dir !== "." || !project.monorepo))
        changelog(
          posix.join(pkg.dir, "CHANGELOG.md"),
          release.newVersion,
          formatter.formatPackage
            ? formatter.formatPackage(structuredClone({ ...context, release }))
            : formatPackage(release),
        );
    }
    let changed = !!release;
    for (const u of updates ?? []) {
      const spec = manifest[u.section]![u.name]!;
      if (spec.startsWith("catalog:")) {
        const changes = catalogChanges.get(spec) ?? new Map<string, string>();
        changes.set(u.name, u.to);
        catalogChanges.set(spec, changes);
      } else {
        manifest[u.section]![u.name] = u.to;
        changed = true;
      }
    }
    if (!changed) continue;
    const indent = pkg.source.match(/\n([ \t]+)"/)?.[1] ?? 2;
    const text = JSON.stringify(manifest, null, indent) + "\n";
    files.set(path, pkg.source.includes("\r\n") ? text.replaceAll("\n", "\r\n") : text);
  }
  project.catalogs?.stage(files, catalogChanges);
  if (!snapshot && project.monorepo && releases.size)
    changelog(
      "CHANGELOG.md",
      date,
      formatter.formatRoot
        ? formatter.formatRoot(structuredClone(context))
        : formatRoot(plan.releases),
    );
  const state = ".deltra/state.json";
  if (files.read(state)?.toString() !== stateSource) throw new Error("Prerelease state changed.");
  if (!snapshot && releases.size)
    files.set(
      state,
      Object.keys(plan.state.packages).length ? JSON.stringify(plan.state, null, 2) + "\n" : null,
    );
  const lock = project.lock && (releases.size || edits.size) ? project.lock : undefined;
  if (lock && !dryRun) updateLock(project, files);
  if (snapshot) return { files, lock };
  const receipt = ".deltra/released.json";
  if (files.read(receipt)?.toString() !== receiptSource)
    throw new Error("Release history changed during planning.");
  if (intents.length || (releases.size && released.size))
    files.set(receipt, JSON.stringify([...released].sort(), null, 2) + "\n");
  for (const intent of intents) {
    const path = ".deltra/" + intent.id;
    if (files.read(path)?.toString() !== intent.source)
      throw new Error("Deltrafile changed: " + path);
    files.set(path, null);
  }
  return { files, lock };
}
