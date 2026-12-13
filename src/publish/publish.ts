import { snapshotLabel } from "../core/snapshotLabel.js";
import { publishDependencies } from "../ecosystems/javascript/publishDependencies.js";
import { gt, prerelease, satisfies, valid, validRange } from "semver";
import { sections, type Project } from "../ecosystems/javascript/readProject.js";
import type { Registry } from "./registry.js";

/** Resolve every target before the first write. Each batch depends only on completed batches. */
export async function publish(
  project: Project,
  registry: Registry,
  dryRun: boolean,
  concurrency: number,
  override?: string,
  beforeWrite?: (published: Set<string>) => void,
) {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32)
    throw new Error("Use --concurrency between 1 and 32.");
  const snapshots = project.packages.filter((p) => snapshotLabel(p.version));
  if (snapshots.length && new Set(snapshots.map((p) => snapshotLabel(p.version))).size > 1)
    throw new Error("Mixed snapshot labels. Use a fresh checkout.");
  const packages = (snapshots.length ? snapshots : project.packages).filter((p) => p.publishable);
  const records = new Map<string, Awaited<ReturnType<Registry["inspect"]>>>();
  for (let i = 0; i < packages.length; i += concurrency) {
    await Promise.all(
      packages
        .slice(i, i + concurrency)
        .map(async (p) => records.set(p.name, await registry.inspect(p))),
    );
  }
  const byName = new Map(project.packages.map((p) => [p.name, p]));
  const tasks = await Promise.all(
    packages.map(async (pkg) => {
      const { name, version } = pkg;
      const info = records.get(name)!;
      const pre = prerelease(version);
      const derived = pre
        ? (typeof pre.at(-1) === "number" && pre.length > 1 ? pre.slice(0, -1) : pre).join(".")
        : "latest";
      const tag =
        override ??
        (snapshots.length ? "snapshot" : undefined) ??
        pkg.group?.publish?.tag ??
        project.config.publish?.tag ??
        pkg.data.publishConfig?.tag ??
        derived;
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(tag) || validRange(tag) || (pre && tag === "latest"))
        throw new Error("Unsafe dist-tag for " + name + ": " + tag + ". Set publish.tag.");
      const current = info.tags[tag];
      const exists = info.versions.includes(version);
      const newer = current && valid(current) && gt(current, version);
      if (newer && !exists)
        throw new Error(name + " would move " + tag + " backwards. Choose a different --tag.");
      const action = exists
        ? !current || (!newer && current !== version)
          ? "tag"
          : "skip"
        : "publish";
      const needs = new Set<string>();
      if (!exists) {
        if (project.tool === "npm") {
          // Catalog resolution changes the in-memory ranges. npm packs the original manifest.
          const manifest: typeof pkg.data = JSON.parse(pkg.source);
          for (const section of sections) {
            for (const range of Object.values(manifest[section] ?? {})) {
              if (/^(workspace|catalog):/.test(range))
                throw new Error("npm cannot publish " + range + " in " + name);
            }
          }
        }
        const provenance = pkg.data.publishConfig?.provenance ?? project.config.publish?.provenance;
        if (provenance === true && project.publisher !== "npm" && project.publisher !== "pnpm")
          throw new Error("Provenance for " + name + " requires publish.tool: npm or pnpm.");
        for (const { dep, spec, local, target } of publishDependencies(pkg, byName)) {
          if (!records.has(dep)) records.set(dep, await registry.inspect(local));
          const published = records.get(dep)!.versions;
          if (!published.some((v) => satisfies(v, target))) {
            if (!satisfies(local.version, target))
              throw new Error(
                name + " needs " + dep + " " + spec + " but no matching version is available.",
              );
            needs.add(dep);
          }
        }
      }
      return { pkg, name, version, registry: info.registry, tag, action, needs };
    }),
  );
  const remaining = tasks.filter((t) => t.action !== "skip");
  const batches = [];
  const done = new Set<string>();
  while (remaining.length) {
    const ready = remaining
      .filter((t) => [...t.needs].every((n) => done.has(n)))
      .slice(0, concurrency);
    if (!ready.length)
      throw new Error(
        "Unpublished dependency cycle: " +
          remaining.map((t) => t.name + " requires " + [...t.needs].join(", ")).join("; "),
      );
    batches.push(ready);
    for (const task of ready) {
      done.add(task.name);
      remaining.splice(remaining.indexOf(task), 1);
    }
  }
  if (!dryRun) {
    beforeWrite?.(new Set(tasks.filter((t) => t.action !== "skip").map((t) => t.name)));
    for (const batch of batches) {
      const results = await Promise.allSettled(
        batch.map((t) => registry.write(t.pkg, t.registry, t.tag, t.action === "tag")),
      );
      const failed = results.find((r) => r.status === "rejected");
      if (failed) throw failed.reason;
    }
  }
  return tasks.map(({ name, version, registry, tag, action }) => ({
    name,
    version,
    registry,
    tag,
    action,
  }));
}
