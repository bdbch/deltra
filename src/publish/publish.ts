import { gt, prerelease, satisfies, valid, validRange } from "semver";
import type { Project } from "../ecosystems/javascript/readProject.js";
import type { Registry } from "./registry.js";

/** Resolve every target before the first write. Each batch depends only on completed batches. */
export async function publish(
  project: Project,
  registry: Registry,
  dryRun: boolean,
  concurrency: number,
  override?: string,
) {
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32)
    throw new Error("Use --concurrency between 1 and 32.");
  const packages = project.packages.filter((p) => p.publishable);
  const records = new Map<string, Awaited<ReturnType<Registry["inspect"]>>>();
  for (let i = 0; i < packages.length; i += concurrency) {
    await Promise.all(
      packages
        .slice(i, i + concurrency)
        .map(async (p) => records.set(p.name, await registry.inspect(p))),
    );
  }
  const tasks = packages.map((pkg) => {
    const { name, version } = pkg;
    const info = records.get(name)!;
    const pre = prerelease(version);
    const derived = pre
      ? (typeof pre.at(-1) === "number" && pre.length > 1 ? pre.slice(0, -1) : pre).join(".")
      : "latest";
    const tag =
      override ??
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
      for (const section of ["dependencies", "optionalDependencies", "peerDependencies"] as const) {
        for (const [dep, spec] of Object.entries(pkg.data[section] ?? {})) {
          const local = project.packages.find((p) => p.name === dep);
          if (!local || dep === name) continue;
          if (!local.publishable)
            throw new Error(name + " depends on private or excluded package " + dep);
          const range = spec.replace(/^workspace:/, "");
          const shorthand = spec.startsWith("workspace:") && ["*", "~", "^"].includes(range);
          if (spec.startsWith("workspace:") && project.tool === "npm")
            throw new Error(
              "npm cannot publish workspace: ranges. Use a supported workspace manager.",
            );
          if (shorthand && !pre && prerelease(local.version))
            throw new Error(name + " would publish a prerelease dependency on " + dep);
          const target = shorthand ? local.version : range;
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
    }
    return { pkg, name, version, registry: info.registry, tag, action, needs };
  });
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
  if (!dryRun)
    for (const batch of batches) {
      const results = await Promise.allSettled(
        batch.map((t) => registry.write(t.pkg, t.registry, t.tag, t.action === "tag")),
      );
      const failed = results.find((r) => r.status === "rejected");
      if (failed) throw failed.reason;
    }
  return tasks.map(({ name, version, registry, tag, action }) => ({
    name,
    version,
    registry,
    tag,
    action,
  }));
}
