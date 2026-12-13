import { posix } from "node:path";
import { formatRoot } from "../changelog/formatRoot.js";
import { formatPackage } from "../changelog/formatPackage.js";
import { insertEntry } from "../changelog/insertEntry.js";
import { updateLock } from "../ecosystems/javascript/updateLock.js";
import { FileSet } from "./fileSet.js";
import type { Prepared } from "./prepare.js";

export function versionFiles(
  { project, intents, plan, stateSource }: Prepared,
  date: string,
  dryRun: boolean,
) {
  const files = new FileSet(project.root);
  const releases = new Map(plan.releases.map((r) => [r.name, r]));
  const edits = new Map(plan.edits.map((e) => [e.name, e.updates]));
  function changelog(path: string, heading: string, body: string) {
    files.set(path, insertEntry(files.read(path)?.toString() ?? "", heading, body));
  }
  for (const pkg of project.packages) {
    const path = posix.join(pkg.dir, "package.json");
    if (files.read(path)?.toString() !== pkg.source) throw new Error("Manifest changed: " + path);
    const release = releases.get(pkg.name);
    const updates = edits.get(pkg.name);
    if (!release && !updates) continue;
    const manifest: typeof pkg.data = JSON.parse(pkg.source);
    if (release) {
      manifest.version = release.newVersion;
      if (pkg.dir !== "." || !project.monorepo)
        changelog(posix.join(pkg.dir, "CHANGELOG.md"), release.newVersion, formatPackage(release));
    }
    for (const u of updates ?? []) manifest[u.section]![u.name] = u.to;
    const indent = pkg.source.match(/\n([ \t]+)"/)?.[1] ?? 2;
    const text = JSON.stringify(manifest, null, indent) + "\n";
    files.set(path, pkg.source.includes("\r\n") ? text.replaceAll("\n", "\r\n") : text);
  }
  if (project.monorepo && releases.size) changelog("CHANGELOG.md", date, formatRoot(plan.releases));
  const state = ".deltra/state.json";
  if (files.read(state)?.toString() !== stateSource) throw new Error("Prerelease state changed.");
  if (releases.size)
    files.set(
      state,
      Object.keys(plan.state.packages).length ? JSON.stringify(plan.state, null, 2) + "\n" : null,
    );
  const lock = project.lock && (releases.size || edits.size) ? project.lock : undefined;
  if (lock && !dryRun) updateLock(project, files);
  for (const intent of intents) {
    const path = ".deltra/" + intent.id;
    if (files.read(path)?.toString() !== intent.source)
      throw new Error("Deltrafile changed: " + path);
    files.set(path, null);
  }
  return { files, lock };
}
