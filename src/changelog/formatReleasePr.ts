import { diff } from "semver";
import type { ReleasePrContext, ReleasePrPackage } from "./formatter.js";

const rank = { patch: 1, minor: 2, major: 3 } as const;
const collapseThreshold = 10;

/** Leave headroom under GitHub's 65,536-character pull request body limit. */
export const maxPrBodyLength = 65000;

const truncatedNotice =
  "\n\n---\n\n*Truncated to fit GitHub's pull request body size limit. Review the Files changed tab for the full diff.*";

function escapeCell(value: string) {
  return value.replaceAll("|", "\\|").replaceAll(/\r?\n/g, " ");
}

function highestBump(release: ReleasePrPackage): "patch" | "minor" | "major" | undefined {
  let highest: "patch" | "minor" | "major" | undefined;
  for (const entry of release.entries) {
    if (!highest || rank[entry.type] > rank[highest]) highest = entry.type;
  }
  return highest;
}

function formatBump(release: ReleasePrPackage) {
  const change = diff(release.oldVersion, release.newVersion);
  const highest = highestBump(release);
  if (release.channel) {
    if (highest) return highest + " (" + release.channel + ")";
    if (release.reasons.some((r) => r.startsWith("Switch to ")))
      return "switch (" + release.channel + ")";
    if (change === "premajor" || change === "preminor" || change === "prepatch")
      return change.slice(3) + " (" + release.channel + ")";
    return "prerelease (" + release.channel + ")";
  }
  if (release.reasons.includes("Finalize prerelease")) return "finalize";
  return change ?? highest ?? "release";
}

function formatReason(reason: string) {
  const note = reason.match(/^(.+\.md) \((patch|minor|major)\)$/);
  if (note) return "`" + note[1] + "` (" + note[2] + ")";
  const group = reason.match(/^(fixed|linked) group (.+)$/);
  if (group) return group[1] + " group `" + group[2] + "`";
  const dep = reason.match(
    /^(dependencies|peerDependencies|optionalDependencies|devDependencies): (.+)$/,
  );
  if (dep) {
    const labels: Record<string, string> = {
      dependencies: "dependency",
      peerDependencies: "peer dependency",
      optionalDependencies: "optional dependency",
      devDependencies: "dev dependency",
    };
    return labels[dep[1]!] + " `" + dep[2] + "`";
  }
  const channel = reason.match(/^Switch to (.+)$/);
  if (channel) return "switch to `" + channel[1] + "`";
  if (reason === "Finalize prerelease") return "finalize prerelease";
  return reason;
}

function formatReleaseRow(r: ReleasePrPackage) {
  const name = "`" + r.name + "`" + (r.publishable ? "" : " *(not published)*");
  const version = "`" + r.oldVersion + "` → `" + r.newVersion + "`";
  const bump = "`" + formatBump(r) + "`";
  const reasons = r.reasons.map(formatReason).join(", ") || "—";
  return "| " + [name, version, bump, reasons].map(escapeCell).join(" | ") + " |";
}

function formatTable(releases: ReleasePrPackage[]) {
  return [
    "| Package | Version | Bump | Reason |",
    "| --- | --- | --- | --- |",
    ...releases.map(formatReleaseRow),
  ].join("\n");
}

function groupReleases(releases: ReleasePrPackage[]) {
  const buckets = new Map<string, { heading: string; releases: ReleasePrPackage[] }>();
  const ungrouped: ReleasePrPackage[] = [];
  for (const release of releases) {
    if (!release.group) {
      ungrouped.push(release);
      continue;
    }
    const key = release.group.name;
    let bucket = buckets.get(key);
    if (!bucket) {
      const meta = [release.group.versioning, release.channel].filter(Boolean).join(" · ");
      bucket = {
        heading: "Group `" + release.group.name + "` (" + meta + ")",
        releases: [],
      };
      buckets.set(key, bucket);
    }
    bucket.releases.push(release);
  }
  const result = [...buckets.values()];
  if (ungrouped.length) result.push({ heading: "Ungrouped", releases: ungrouped });
  return result;
}

function formatChangelogItem(release: ReleasePrPackage, headingLevel: string, collapse: boolean) {
  const body = release.changelog.trim();
  if (collapse) {
    return (
      "<details>\n" +
      "<summary><code>" +
      release.name +
      "</code> <code>" +
      release.newVersion +
      "</code></summary>\n\n" +
      body +
      "\n\n</details>"
    );
  }
  return headingLevel + " `" + release.name + "` `" + release.newVersion + "`\n\n" + body;
}

/** Trim an oversized pull request body at a line boundary and append a notice. */
export function truncatePrBody(body: string, maxLength = maxPrBodyLength) {
  if (body.length <= maxLength) return body;
  const budget = Math.max(0, maxLength - truncatedNotice.length);
  if (budget === 0) return body.slice(0, maxLength);
  let cut = body.slice(0, budget);
  const newline = cut.lastIndexOf("\n");
  if (newline > budget * 0.5) cut = cut.slice(0, newline);
  return cut.trimEnd() + truncatedNotice;
}

function formatTruncatedReleases(
  intro: string,
  releases: ReleasePrPackage[],
  tail: string[],
  maxLength: number,
) {
  const header = "## Releases\n\n| Package | Version | Bump | Reason |\n| --- | --- | --- | --- |";
  const suffix = (remaining: number) =>
    remaining > 0
      ? "\n\n*...and " +
        remaining +
        " more " +
        (remaining === 1 ? "package" : "packages") +
        ". Review the Files changed tab for the full release diff.*"
      : "";
  const tailText = tail.length ? "\n\n" + tail.join("\n\n") : "";
  const rows: string[] = [];
  for (let i = 0; i < releases.length; i++) {
    const row = formatReleaseRow(releases[i]!);
    const remaining = releases.length - (i + 1);
    const candidate =
      intro + "\n\n" + header + "\n" + [...rows, row].join("\n") + suffix(remaining) + tailText;
    if (candidate.length > maxLength) break;
    rows.push(row);
  }
  if (!rows.length) {
    const fallback = [
      intro,
      "## Releases\n\n" +
        releases.length +
        " packages prepared for release. Review the Files changed tab for the full release diff.",
      ...tail,
    ].join("\n\n");
    return truncatePrBody(fallback, maxLength);
  }
  const remaining = releases.length - rows.length;
  return intro + "\n\n" + header + "\n" + rows.join("\n") + suffix(remaining) + tailText;
}

export function formatReleasePr(context: ReleasePrContext, maxLength = maxPrBodyLength) {
  const scopeLabel = context.target ? " for `" + context.target.name + "`" : "";
  const intro = context.releases.length
    ? "Deltra opened this PR to prepare the next release" +
      scopeLabel +
      ". Merge it to apply the version bumps and changelogs below."
    : "Deltra opened this PR to apply the pending release metadata updates" +
      scopeLabel +
      " below.";
  const hasGroups = context.releases.some((r) => r.group);
  const collapse = context.releases.length > collapseThreshold;

  let releasesSection = "";
  let changelogSection = "";
  if (context.releases.length) {
    if (hasGroups) {
      const groups = groupReleases(context.releases);
      releasesSection =
        "## Releases\n\n" +
        groups.map((g) => "### " + g.heading + "\n\n" + formatTable(g.releases)).join("\n\n");
      changelogSection =
        "## Changelog\n\n" +
        groups
          .map(
            (g) =>
              "### " +
              g.heading +
              "\n\n" +
              g.releases.map((r) => formatChangelogItem(r, "####", collapse)).join("\n\n"),
          )
          .join("\n\n");
    } else {
      releasesSection = "## Releases\n\n" + formatTable(context.releases);
      changelogSection =
        "## Changelog\n\n" +
        context.releases.map((r) => formatChangelogItem(r, "###", collapse)).join("\n\n");
    }
  }

  const releasedNames = new Set(context.releases.map((r) => r.name));
  const extraEdits = context.edits.filter((edit) => !releasedNames.has(edit.name));
  const editRows = extraEdits.flatMap((edit) =>
    edit.updates.map(
      (u) =>
        "| " +
        [
          "`" + edit.name + "`",
          "`" + u.name + "`",
          "`" + u.section + "`",
          "`" + u.from + "` → `" + u.to + "`",
        ]
          .map(escapeCell)
          .join(" | ") +
        " |",
    ),
  );
  const editsFull = editRows.length
    ? "<details>\n<summary>Dependency manifest updates (" +
      editRows.length +
      ")</summary>\n\n| Package | Dependency | Section | Range |\n| --- | --- | --- | --- |\n" +
      editRows.join("\n") +
      "\n\n</details>"
    : "";
  const editsCompact = editRows.length
    ? "Dependency manifest updates: " +
      editRows.length +
      (editRows.length === 1 ? " update" : " updates") +
      ". See the Files changed tab for details."
    : "";

  const partial = context.partial ?? [];
  const deltrafileItems = [
    ...context.consumed.map((id) => "- `" + id + "`"),
    ...partial.map((id) => "- `" + id + "` *(partially consumed)*"),
  ];
  const consumedFull = deltrafileItems.length
    ? "<details>\n<summary>Consumed deltrafiles (" +
      deltrafileItems.length +
      ")</summary>\n\n" +
      deltrafileItems.join("\n") +
      "\n\n</details>"
    : "";
  const consumedCompact = deltrafileItems.length
    ? "Consumed deltrafiles: " +
      deltrafileItems.length +
      (deltrafileItems.length === 1 ? " file" : " files") +
      ". See the Files changed tab for details."
    : "";

  const join = (parts: string[]) => parts.filter(Boolean).join("\n\n");

  // Stage 1: full PR body.
  const full = join([intro, releasesSection, changelogSection, editsFull, consumedFull]);
  if (full.length <= maxLength) return full;

  // Stage 2a: collapse secondary metadata lists to one-line summaries.
  const compactMeta = join([
    intro,
    releasesSection,
    changelogSection,
    editsCompact,
    consumedCompact,
  ]);
  if (compactMeta.length <= maxLength) return compactMeta;

  // Stage 2b: keep the full Releases table and point reviewers to CHANGELOG.md diffs.
  const changelogNote = context.releases.length
    ? "## Changelog\n\nFull changelogs exceed GitHub's pull request body size limit. Review the generated `CHANGELOG.md` files in the Files changed tab."
    : "";
  const withoutChangelogs = join([
    intro,
    releasesSection,
    changelogNote,
    editsCompact,
    consumedCompact,
  ]);
  if (withoutChangelogs.length <= maxLength) return withoutChangelogs;

  // Stage 3: truncate the Releases table cleanly at a row boundary.
  if (context.releases.length) {
    return formatTruncatedReleases(
      intro,
      context.releases,
      [changelogNote, editsCompact, consumedCompact].filter(Boolean),
      maxLength,
    );
  }
  return truncatePrBody(withoutChangelogs, maxLength);
}
