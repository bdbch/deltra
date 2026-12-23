import { z } from "zod";
import { providerConfigSchema } from "../providers/index.js";

const name = z.string().regex(/\S/, "Expected a nonempty name.");
const identifier = /(?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)/.source;
const channel = z
  .string()
  .refine(
    (value) => !/^snapshot(?:\.|$)/.test(value),
    "The snapshot channel is reserved for version --snapshot.",
  )
  .regex(
    new RegExp(`^${identifier}(?:\\.${identifier})*$`),
    "Expected a SemVer prerelease identifier such as alpha or beta.",
  );
const releaseMakeLatest = z.union([z.boolean(), z.literal("legacy")]);
const groupReleases = z.strictObject({
  tag: z.string().includes("{version}").optional(),
  makeLatest: releaseMakeLatest.optional(),
});
const overrides = {
  prerelease: channel.nullable().optional(),
  dependencyUpdates: z.enum(["out-of-range", "always"]).optional(),
  publish: z.strictObject({ tag: name }).optional(),
};

const group = z.strictObject({
  ...overrides,
  packages: z
    .array(name)
    .min(1)
    .refine(
      (patterns) => patterns.some((pattern) => !pattern.startsWith("!")),
      "Expected at least one positive package pattern.",
    ),
  versioning: z.enum(["independent", "fixed", "linked"]).default("independent"),
  releases: groupReleases.optional(),
});

/** Shared input contract for deltra.yaml and the editor schema. */
export const configSchema = z.strictObject({
  ...overrides,
  publish: z
    .strictObject({
      tool: z.literal("npm").optional(),
      tag: name.optional(),
      provenance: z.boolean().optional(),
      exclude: z.array(name).optional(),
    })
    .optional(),
  formatter: name.optional(),
  provider: providerConfigSchema.optional(),
  includeRoot: z.boolean().optional(),
  groups: z
    .record(name, group)
    .refine((value) => Object.keys(value).length > 0, "Expected at least one group."),
  changedFilePatterns: z.array(name).min(1).optional(),
  ignore: z.array(name).default([]),
  releasePr: z
    .strictObject({
      mode: z.enum(["single", "per-target"]).optional(),
    })
    .optional(),
  releases: z
    .strictObject({
      strategy: z.enum(["none", "package", "group", "project"]).optional(),
      tag: z.string().includes("{version}").optional(),
      groupTag: z.string().includes("{version}").optional(),
      makeLatest: releaseMakeLatest.optional(),
    })
    .optional(),
});
