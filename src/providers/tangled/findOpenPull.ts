import { z } from "zod";
import type { connectTangled } from "./connectTangled.js";

const pageSchema = z.object({
  cursor: z.string().nullish(),
  items: z.array(
    z.object({
      uri: z.string(),
      cid: z.string().optional(),
      state: z.string(),
      value: z.looseObject({
        targetBranch: z.string(),
        title: z.object({ text: z.string() }),
        body: z.object({ text: z.string() }).optional(),
      }),
    }),
  ),
});
const patchesSchema = z.object({
  items: z.array(
    z.object({
      value: z.object({
        base: z.object({ oid: z.string() }),
        head: z.object({ oid: z.string() }),
        source: z.object({ repo: z.string(), branch: z.string().optional() }).optional(),
      }),
    }),
  ),
});

/** Tangled derives the current state from all maintainers' changes. */
export async function findOpenPull(
  { query, repoDid, author }: Awaited<ReturnType<typeof connectTangled>>,
  base: string,
  branch: string,
) {
  let cursor: string | undefined;
  do {
    const params: Record<string, string> = { subject: repoDid, author, status: "open" };
    if (cursor) params.cursor = cursor;
    const page = pageSchema.parse(await query("org.tangled.repo.listPulls", params));
    for (const pull of page.items) {
      if (pull.state !== "open" || pull.value.targetBranch !== base) continue;
      const patches = patchesSchema.parse(
        await query("org.tangled.temp.review.listPatches", {
          ticket: pull.uri,
          limit: "1",
          order: "desc",
        }),
      );
      const patch = patches.items[0]?.value;
      if (patch?.source?.repo === repoDid && patch.source.branch === branch) return { pull, patch };
    }
    cursor = page.cursor ?? undefined;
  } while (cursor);
}
