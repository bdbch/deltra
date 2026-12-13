import { z } from "zod";
import { valid, prerelease, lt } from "semver";
import { bump } from "../deltrafiles/parseIntent.js";

const version = z.string().refine((v) => valid(v) === v);
export const lifecycle = z
  .strictObject({
    version,
    baseline: version,
    target: version,
    channel: z.string().min(1),
    counters: z.record(z.string(), z.number().int().nonnegative()),
    entries: z.array(z.object({ id: z.string(), summary: z.string(), type: bump })),
  })
  .refine(
    (entry) =>
      !prerelease(entry.target) &&
      lt(entry.baseline, entry.target) &&
      Object.hasOwn(entry.counters, entry.channel) &&
      entry.version === entry.target + "-" + entry.channel + "." + entry.counters[entry.channel],
    "Inconsistent prerelease version, baseline or counter.",
  );
export type Lifecycle = z.infer<typeof lifecycle>;
export const stateSchema = z.strictObject({
  schemaVersion: z.literal(1),
  packages: z.record(z.string(), lifecycle),
});
