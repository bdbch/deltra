import type { z } from "zod";

/** Controls whether a created release is marked as the latest release on providers that support it. */
export type MakeLatest = "true" | "false" | "legacy";

/** HTTP transport function used by git forge providers. */
export type ProviderFetch = (url: string, options: RequestInit) => Promise<Response>;

/** Base options supported across git forge providers in deltra.yaml. */
export interface ProviderOptions {
  /** Optional API or instance base URL for self-hosted forge instances. */
  url?: string;
  /** Optional Git remote name to use instead of "origin". */
  remote?: string;
}

/** Contract implemented by git forge providers for release PRs and forge releases. */
export interface Provider {
  /** Check credentials before pushing a release branch. */
  validatePull?(): void;
  pull(base: string, branch: string, body: string, title?: string): Promise<string>;
  release(
    tag: string,
    body: string,
    prerelease: boolean,
    sha: string,
    makeLatest?: MakeLatest,
  ): Promise<void>;
}

/** Runtime context passed to a registered provider factory. */
export interface ProviderContext<TOptions extends ProviderOptions = ProviderOptions> {
  root: string;
  options: TOptions;
  send: ProviderFetch;
  env: NodeJS.ProcessEnv;
}

/** Self-contained registration metadata and factory for a git forge provider. */
export interface ProviderDefinition<
  TName extends string = string,
  TOptions extends ProviderOptions = ProviderOptions,
> {
  /** Identifier used in deltra.yaml and --provider. */
  readonly name: TName;
  /** Environment variable names holding provider credentials to strip from package manager processes. */
  readonly envSecrets: readonly string[];
  /** Optional provider-specific deltra.yaml fields beyond type, url, and remote. */
  readonly configFields?: z.ZodRawShape;
  /** Create a provider instance for the given repository and options. */
  create(context: ProviderContext<TOptions>): Provider;
}
