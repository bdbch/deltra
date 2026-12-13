import picomatch from "picomatch";
import type { Project } from "../ecosystems/javascript/readProject.js";
import { git } from "./git.js";
export function changedPackages(project: Project, since: string) {
  if (!since.trim()) throw new Error("Expected a Git ref after --since.");
  const run = (...args: [string, ...string[]]) => git(project.root, ...args);
  const ref = run("rev-parse", "--verify", "--end-of-options", since + "^{commit}").trim();
  const base = run("merge-base", ref, "HEAD").trim();
  const paths = (...args: [string, ...string[]]) =>
    run(...args)
      .split("\0")
      .filter(Boolean);
  const diff = (filter: string) =>
    paths(
      "diff",
      "--relative",
      "--no-renames",
      "--name-only",
      "-z",
      "--diff-filter=" + filter,
      base,
      "--",
      ".",
    );
  const added = new Set([
    ...diff("A"),
    ...paths("ls-files", "--others", "--exclude-standard", "-z", "--", "."),
  ]);
  const modified = new Set([...added, ...diff("MT")]);
  const dirs = [
    ...project.packages.map(({ name, dir }) => ({ dir, name })),
    ...project.ignoredDirs.map((dir) => ({ dir, name: "" })),
  ].sort((a, b) => (a.dir === "." ? 1 : b.dir === "." ? -1 : b.dir.length - a.dir.length));
  const patterns = project.config.changedFilePatterns ?? ["**"];
  const include = patterns.filter((p) => !p.startsWith("!"));
  const matches = picomatch(include.length ? include : ["**"], {
    dot: true,
    ignore: patterns.filter((p) => p.startsWith("!")).map((p) => p.slice(1)),
  });
  const packages = new Set<string>();
  for (const path of [...modified, ...diff("D")]) {
    if (path.startsWith(".deltra/") || path === "deltra.yaml") continue;
    const owner = dirs.find((p) => p.dir === "." || path.startsWith(p.dir + "/"));
    if (owner?.name && matches(owner.dir === "." ? path : path.slice(owner.dir.length + 1)))
      packages.add(owner.name);
  }
  return { added, modified, packages: [...packages].sort() };
}
