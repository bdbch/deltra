export function insertEntry(source: string, heading: string, body: string) {
  const text = source.replaceAll("\r\n", "\n");
  const header = "## " + heading;
  const index = text.search(/^## /m);
  const title = text.match(/^# .*(?:\n|$)/)?.[0];
  const offset = index >= 0 ? index : (title?.length ?? 0);
  const before = text.slice(0, offset).trimEnd() || "# Changelog";
  let after = text.slice(offset);
  if (after.split("\n")[0] === header) after = after.slice(header.length);
  const updated = [before, header, body.trim(), after.trimStart()].join("\n\n").trimEnd() + "\n";
  return source.includes("\r\n") ? updated.replaceAll("\n", "\r\n") : updated;
}
