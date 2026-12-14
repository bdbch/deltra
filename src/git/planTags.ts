import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { prerelease } from "semver";
import type { Package, Project } from "../ecosystems/javascript/readProject.js";
import type { MakeLatest } from "../providers/types.js";
import { git } from "./git.js";

function changedVersionsAtHead(project: Project): Set<string> {
  const changed = new Set<string>();
  try {
    git(project.root, "rev-parse", "--verify", "HEAD^");
  } catch {
    return changed;
  }
  for (const pkg of project.packages) {
    if (!pkg.publishable) continue;
    const manifestPath = posix.join(pkg.dir, "package.json");
    try {
      const previous = JSON.parse(git(project.root, "show", "HEAD^:" + manifestPath)) as {
        version?: unknown;
      };
      if (previous.version !== pkg.version) changed.add(pkg.name);
    } catch {
      changed.add(pkg.name);
    }
  }
  return changed;
}

function readChangelogEntry(root: string, pkg: Package): string | undefined {
  const path = join(root, pkg.dir, "CHANGELOG.md");
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile()) return undefined;
  const lines = readFileSync(path, "utf8").replaceAll("\r\n", "\n").split("\n");
  const header = "## " + pkg.version;
  const start = lines.findIndex((line) => line.trim() === header);
  if (start === -1) return undefined;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i]!.startsWith("## ")) {
      end = i;
      break;
    }
  }
  const body = lines
    .slice(start + 1, end)
    .join("\n")
    .trim();
  return body || undefined;
}

function formatReleaseBody(root: string, pkgs: Package[]) {
  const sorted = [...pkgs].sort((a, b) => a.name.localeCompare(b.name));
  if (sorted.length === 1) {
    const pkg = sorted[0]!;
    return readChangelogEntry(root, pkg) ?? pkg.name + "@" + pkg.version;
  }
  const entries = sorted.map((pkg) => ({ pkg, notes: readChangelogEntry(root, pkg) }));
  if (!entries.some((entry) => entry.notes)) {
    return sorted.map((p) => p.name + "@" + p.version).join("\n");
  }
  return entries
    .map(({ pkg, notes }) =>
      notes
        ? "### " + pkg.name + "@" + pkg.version + "\n\n" + notes
        : "### " + pkg.name + "@" + pkg.version,
    )
    .join("\n\n");
}

function resolveMakeLatest(value: boolean | "legacy" | undefined, pre: boolean): MakeLatest {
  if (pre) return "false";
  if (value === true) return "true";
  if (value === "legacy") return "legacy";
  return "false";
}

export function planTags(
  project: Project,
  withReleases: boolean,
  published?: Set<string>,
  remoteName = "origin",
) {
  const { root, config } = project;
  if (git(root, "status", "--porcelain", "--untracked-files=no").trim())
    throw new Error("Commit version changes before tagging.");
  const sha = git(root, "rev-parse", "HEAD").trim();
  const remote = new Map<string, string>();
  for (const line of git(root, "ls-remote", "--tags", remoteName).trim().split("\n")) {
    const [id, ref] = line.split("\t");
    if (ref) remote.set(ref.slice(10).replace(/\^\{\}$/, ""), id!);
  }
  const strategy = withReleases
    ? (config.releases?.strategy ?? (config.groups.length ? "group" : "project"))
    : "none";
  const template = config.releases?.tag ?? (project.monorepo ? "{name}@{version}" : "v{version}");
  const changedAtHead = published !== undefined ? changedVersionsAtHead(project) : undefined;
  const tags = new Set<string>();
  const seen = new Set<string>();
  const seenReleaseTags = new Set<string>();
  const groupBuckets = new Map<string, Package[]>();
  const projectBucket: Package[] = [];
  const releases: { tag: string; body: string; pre: boolean; makeLatest: MakeLatest }[] = [];
  const standaloneReleases: {
    tag: string;
    body: string;
    pre: boolean;
    makeLatest: MakeLatest;
  }[] = [];

  function addRelease(release: {
    tag: string;
    body: string;
    pre: boolean;
    makeLatest: MakeLatest;
  }) {
    if (seenReleaseTags.has(release.tag))
      throw new Error(
        "Duplicate release tag " +
          release.tag +
          ". Include {group} or {name} in the release tag template.",
      );
    seenReleaseTags.add(release.tag);
    releases.push(release);
  }

  for (const p of project.packages) {
    if (!p.publishable) continue;
    const tag = template.replaceAll("{name}", p.name).replaceAll("{version}", p.version);
    if (seen.has(tag))
      throw new Error("Duplicate tag " + tag + ". Include {name} in releases.tag.");
    seen.add(tag);
    git(root, "check-ref-format", "refs/tags/" + tag);
    if (
      published !== undefined &&
      !published.has(p.name) &&
      !changedAtHead!.has(p.name) &&
      remote.get(tag) !== sha
    )
      continue;
    if (remote.has(tag) && remote.get(tag) !== sha) continue;
    if (!remote.has(tag)) tags.add(tag);
    const pre = !!prerelease(p.version);
    if (strategy === "package" || (strategy !== "none" && !project.monorepo)) {
      addRelease({
        tag,
        body: formatReleaseBody(root, [p]),
        pre,
        makeLatest: resolveMakeLatest(
          p.group?.releases?.makeLatest ?? config.releases?.makeLatest,
          pre,
        ),
      });
    } else if (strategy === "group") {
      if (p.group) {
        const list = groupBuckets.get(p.group.name) ?? [];
        list.push(p);
        groupBuckets.set(p.group.name, list);
      } else {
        standaloneReleases.push({
          tag,
          body: formatReleaseBody(root, [p]),
          pre,
          makeLatest: resolveMakeLatest(config.releases?.makeLatest, pre),
        });
      }
    } else if (strategy === "project") {
      projectBucket.push(p);
    }
  }

  for (const [groupName, pkgs] of groupBuckets) {
    const group = pkgs[0]!.group!;
    const groupTemplate = group.releases?.tag;
    let tag: string;
    if (groupTemplate) {
      const uniqueVersions = [...new Set(pkgs.map((p) => p.version))];
      if (uniqueVersions.length > 1) {
        throw new Error(
          "Group " +
            groupName +
            " has multiple versions (" +
            uniqueVersions.join(", ") +
            "). Use fixed or linked versioning when configuring a {version} group tag template.",
        );
      }
      tag = groupTemplate
        .replaceAll("{group}", groupName)
        .replaceAll("{version}", uniqueVersions[0]!);
    } else {
      const lines = pkgs
        .map((p) => p.name + "@" + p.version)
        .sort()
        .join("\n");
      tag =
        "deltra/group/" +
        encodeURIComponent(groupName) +
        "/" +
        createHash("sha256").update(lines).digest("hex").slice(0, 12);
    }
    git(root, "check-ref-format", "refs/tags/" + tag);
    if (remote.has(tag) && remote.get(tag) !== sha)
      throw new Error(
        "Release tag " +
          tag +
          " points to another commit. Check " +
          remoteName +
          " before publishing.",
      );
    if (!remote.has(tag)) tags.add(tag);
    const pre = pkgs.some((p) => !!prerelease(p.version));
    addRelease({
      tag,
      body: formatReleaseBody(root, pkgs),
      pre,
      makeLatest: resolveMakeLatest(group.releases?.makeLatest, pre),
    });
  }

  for (const release of standaloneReleases) addRelease(release);

  if (projectBucket.length) {
    const lines = projectBucket
      .map((p) => p.name + "@" + p.version)
      .sort()
      .join("\n");
    const tag = "deltra/project/" + createHash("sha256").update(lines).digest("hex").slice(0, 12);
    git(root, "check-ref-format", "refs/tags/" + tag);
    if (remote.has(tag) && remote.get(tag) !== sha)
      throw new Error(
        "Release tag " +
          tag +
          " points to another commit. Check " +
          remoteName +
          " before publishing.",
      );
    if (!remote.has(tag)) tags.add(tag);
    const pre = projectBucket.some((p) => !!prerelease(p.version));
    addRelease({
      tag,
      body: formatReleaseBody(root, projectBucket),
      pre,
      makeLatest: resolveMakeLatest(config.releases?.makeLatest, pre),
    });
  }

  return { sha, tags: [...tags], releases };
}
