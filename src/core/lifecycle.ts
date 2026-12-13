import { z } from "zod";
import { valid } from "semver";
import { bump } from "../deltrafiles/parseIntent.js";

const version = z.string().refine((v) => valid(v) === v);
export const lifecycle = z.strictObject({
  version,
  baseline: version,
  target: version,
  channel: z.string(),
  counters: z.record(z.string(), z.number().int().nonnegative()),
  entries: z.array(z.object({ id: z.string(), summary: z.string(), type: bump })),
});
export type Lifecycle = z.infer<typeof lifecycle>;
export const stateSchema = z.strictObject({
  schemaVersion: z.literal(1),
  packages: z.record(z.string(), lifecycle),
});
