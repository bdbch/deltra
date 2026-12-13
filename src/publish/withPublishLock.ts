import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { realpathSync, writeFileSync, unlinkSync } from "node:fs";

/** Serialize registry inspection, writes and tag reconciliation within one checkout. */
export async function withPublishLock<T>(root: string, run: () => Promise<T>) {
  const key = createHash("sha256").update(realpathSync(root)).digest("hex");
  const path = join(tmpdir(), "deltra-publish-" + key + ".lock");
  try {
    writeFileSync(path, String(process.pid), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw new Error(
        "Another publish may be running. Check the process ID in " +
          path +
          " before removing a stale lock.",
      );
    throw error;
  }
  try {
    return await run();
  } finally {
    unlinkSync(path);
  }
}
