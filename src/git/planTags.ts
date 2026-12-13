import { createHash } from "node:crypto";
import { prerelease } from "semver";
import { git } from "./git.js";
import type { Project } from "../ecosystems/javascript/readProject.js";

export function planTags(project: Project, withReleases: boolean) {
  const { root, config } = project;
  if (git(root, "status", "--porcelain", "--untracked-files=no").trim())
    throw new Error("Commit version changes before tagging.");
  const sha = git(root, "rev-parse", "HEAD").trim();
  const remote = new Map<string, string>();
  for (const line of git(root, "ls-remote", "--tags", "origin").trim().split("\n")) {
    const [id, ref] = line.split("\t");
    if (ref) remote.set(ref.slice(10).replace(/\^\{\}$/, ""), id!);
  }
  const strategy = withReleases
    ? (config.releases?.strategy ?? (config.groups.length ? "group" : "project"))
    : "none";
  const template = config.releases?.tag ?? (project.monorepo ? "{name}@{version}" : "v{version}");
  const tags = new Set<string>();
  const seen = new Set<string>();
  const groups = new Map<string, string[]>();
  const releases = [];
  for (const p of project.packages) {
    if (!p.publishable) continue;
    const tag = template.replaceAll("{name}", p.name).replaceAll("{version}", p.version);
    if (seen.has(tag))
      throw new Error("Duplicate tag " + tag + ". Include {name} in releases.tag.");
    seen.add(tag);
    git(root, "check-ref-format", "refs/tags/" + tag);
    if (remote.has(tag) && remote.get(tag) !== sha) continue;
    if (!remote.has(tag)) tags.add(tag);
    const body = p.name + "@" + p.version;
    const pre = !!prerelease(p.version);
    if (strategy === "package" || (strategy !== "none" && !project.monorepo))
      releases.push({ tag, body, pre });
    else if (strategy !== "none") {
      const key =
        strategy === "group" && p.group ? "group/" + encodeURIComponent(p.group.name) : "project";
      const lines = groups.get(key) ?? [];
      lines.push(body);
      groups.set(key, lines);
    }
  }
  for (const [key, lines] of groups) {
    const body = lines.sort().join("\n");
    const tag =
      "deltra/" + key + "/" + createHash("sha256").update(body).digest("hex").slice(0, 12);
    git(root, "check-ref-format", "refs/tags/" + tag);
    if (remote.has(tag) && remote.get(tag) !== sha)
      throw new Error(
        "Release tag " + tag + " points to another commit. Check origin before publishing.",
      );
    if (!remote.has(tag)) tags.add(tag);
    releases.push({
      tag,
      body,
      pre: lines.some((line) => !!prerelease(line.slice(line.lastIndexOf("@") + 1))),
    });
  }
  return { sha, tags: [...tags], releases };
}
