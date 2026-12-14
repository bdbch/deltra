import { z } from "zod";
import { codebergProvider, forgejo, forgejoProvider, giteaProvider } from "./forgejo.js";
import { github, githubProvider } from "./github.js";
import { gitlab, gitlabProvider } from "./gitlab.js";
import { extractRemoteHost, providerUrlSchema } from "./remote.js";
import { tangled, tangledProvider, type TangledProviderOptions } from "./tangled.js";
import type {
  MakeLatest,
  Provider,
  ProviderContext,
  ProviderDefinition,
  ProviderFetch,
  ProviderOptions,
} from "./types.js";

/** Default git forge provider when omitted from deltra.yaml and CLI flags. */
export const DEFAULT_PROVIDER = "github" as const;

/** Per-provider options map. Extend this interface when registering new built-in providers. */
export interface ProviderOptionsMap {
  github: ProviderOptions;
  codeberg: ProviderOptions;
  forgejo: ProviderOptions;
  gitea: ProviderOptions;
  tangled: TangledProviderOptions;
  gitlab: ProviderOptions;
}

/** Registered git forge provider identifiers. */
export const PROVIDER_TYPES = [
  "github",
  "codeberg",
  "forgejo",
  "gitea",
  "tangled",
  "gitlab",
] as const satisfies readonly (keyof ProviderOptionsMap)[];

/** Supported git forge provider identifier. */
export type ProviderType = keyof ProviderOptionsMap;

/** Normalized provider configuration resolved from deltra.yaml. */
export type ProviderConfig = {
  [K in ProviderType]: { type: K } & ProviderOptionsMap[K];
}[ProviderType];

/** Raw provider value accepted in deltra.yaml (string shorthand or object form). */
export type ProviderConfigInput = ProviderType | ProviderConfig;

type ProviderRegistry = {
  [K in ProviderType]: ProviderDefinition<K, ProviderOptionsMap[K]>;
};

const providers: ProviderRegistry = {
  github: githubProvider,
  codeberg: codebergProvider,
  forgejo: forgejoProvider,
  gitea: giteaProvider,
  tangled: tangledProvider,
  gitlab: gitlabProvider,
};

const remoteName = z.string().regex(/^[^\s-]\S*$/, "Expected a valid Git remote name.");

function objectSchemaFor<K extends ProviderType>(type: K) {
  const definition = providers[type];
  return z.strictObject({
    type: z.literal(definition.name),
    url: providerUrlSchema.optional(),
    remote: remoteName.optional(),
    ...definition.configFields,
  });
}

const [firstProvider, ...otherProviders] = PROVIDER_TYPES;

/** Shared Zod schema for the top-level `provider` option in deltra.yaml. */
export const providerConfigSchema = z.union([
  z.enum(PROVIDER_TYPES),
  objectSchemaFor(firstProvider),
  ...otherProviders.map((type) => objectSchemaFor(type)),
]);

const secretEnvNames = new Set(
  PROVIDER_TYPES.flatMap((type) => providers[type].envSecrets.map((name) => name.toUpperCase())),
);

/** Return all sensitive environment variable names declared by registered providers. */
export function getProviderSecretEnvVars(): readonly string[] {
  return PROVIDER_TYPES.flatMap((type) => providers[type].envSecrets);
}

/** Check whether an environment variable holds a credential belonging to a registered forge provider. */
export function isProviderSecretEnvVar(key: string): boolean {
  return secretEnvNames.has(key.toUpperCase());
}

/** Type guard for registered git forge provider identifiers. */
export function isProviderType(value: string): value is ProviderType {
  return (PROVIDER_TYPES as readonly string[]).includes(value);
}

/** Validate a provider identifier from CLI arguments or configuration. */
export function parseProviderType(value: string): ProviderType {
  if (isProviderType(value)) return value;
  throw new Error(
    `Unknown provider "${value}". Supported providers: ${PROVIDER_TYPES.join(", ")}.`,
  );
}

/** Normalize an optional deltra.yaml provider value into its canonical object form. */
export function normalizeProviderConfig(input?: ProviderConfigInput): ProviderConfig {
  if (input === undefined) return { type: DEFAULT_PROVIDER };
  if (typeof input === "string") return { type: input };
  return { ...input };
}

/**
 * Merge a normalized deltra.yaml provider configuration with an optional CLI `--provider` override.
 * Provider-specific options (such as `url` and `remote`) are only preserved when the override
 * matches the configured provider type so settings never leak across providers.
 */
export function resolveProviderConfig(
  configured: ProviderConfig = { type: DEFAULT_PROVIDER },
  override?: string,
): ProviderConfig {
  if (override === undefined) return configured;
  const type = parseProviderType(override);
  if (type === configured.type) return configured;
  return { type };
}

/** Instantiate a registered git forge provider from a resolved provider configuration. */
export function createProvider(
  root: string,
  config: ProviderConfig = { type: DEFAULT_PROVIDER },
  send: ProviderFetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
): Provider {
  const { type, ...options } = config;
  return providers[type].create({ root, options, send, env });
}

/** Resolve provider configuration (deltra.yaml + optional CLI override) and instantiate the provider. */
export function resolveProvider(
  root: string,
  configured?: ProviderConfig,
  override?: string,
  send: ProviderFetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
): Provider {
  return createProvider(root, resolveProviderConfig(configured, override), send, env);
}

export {
  codebergProvider,
  extractRemoteHost,
  forgejo,
  forgejoProvider,
  giteaProvider,
  github,
  githubProvider,
  gitlab,
  gitlabProvider,
  providerUrlSchema,
  tangled,
  tangledProvider,
};
export type {
  MakeLatest,
  Provider,
  ProviderContext,
  ProviderDefinition,
  ProviderFetch,
  ProviderOptions,
  TangledProviderOptions,
};
