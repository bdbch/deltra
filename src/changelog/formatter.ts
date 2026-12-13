/** The version data and notes available to a changelog formatter. */
export interface ReleaseInfo {
  name: string;
  oldVersion: string;
  newVersion: string;
  reasons: string[];
  entries: { id: string; summary: string; type: "patch" | "minor" | "major" }[];
  updates: { name: string; version: string; section: string; from: string; to: string }[];
}

/** The date is a UTC calendar date. Deltra owns the heading and file path. */
export interface FormatContext {
  schemaVersion: 1;
  date: string;
  releases: ReleaseInfo[];
}

/** Package metadata attached to a release in pull request contexts. */
export interface ReleasePrPackage extends ReleaseInfo {
  channel: string | null;
  publishable: boolean;
  group?: { name: string; versioning: "independent" | "fixed" | "linked" };
  changelog: string;
}

/** Dependency range updates applied to a package manifest. */
export interface DependencyEditInfo {
  name: string;
  updates: { name: string; version: string; section: string; from: string; to: string }[];
}

/** Context passed to formatReleasePr. */
export interface ReleasePrContext {
  schemaVersion: 1;
  date: string;
  monorepo: boolean;
  base: string;
  branch: string;
  target?: { kind: "group" | "package"; name: string };
  releases: ReleasePrPackage[];
  edits: DependencyEditInfo[];
  consumed: string[];
  partial?: string[];
}

/** Return Markdown. Omit a method to use the built-in formatter. */
export interface Formatter {
  formatRoot?(context: FormatContext): string;
  formatPackage?(context: FormatContext & { release: ReleaseInfo }): string;
  /** Return the full pull request body as Markdown. */
  formatReleasePr?(context: ReleasePrContext): string;
}

/** Type check a formatter module exported as the default export. */
export function defineFormatter(formatter: Formatter): Formatter {
  return formatter;
}
