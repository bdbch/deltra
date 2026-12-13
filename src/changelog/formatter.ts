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

/** Return a Markdown fragment. Omit a method to use the built-in formatter. */
export interface Formatter {
  formatRoot?(context: FormatContext): string;
  formatPackage?(context: FormatContext & { release: ReleaseInfo }): string;
}

/** Type check a formatter module exported as the default export. */
export function defineFormatter(formatter: Formatter): Formatter {
  return formatter;
}
