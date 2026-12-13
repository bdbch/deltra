import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { afterEach } from "bun:test";
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
export function project(files: Record<string, unknown> = {}) {
  const root = mkdtempSync(join(tmpdir(), "deltra-test-"));
  roots.push(root);
  function write(path: string, value: unknown) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(
      join(root, path),
      typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n",
    );
  }
  for (const [path, value] of Object.entries({
    "package.json": { name: "example", version: "1.0.0" },
    ...files,
  }))
    write(path, value);
  return { root, write };
}
