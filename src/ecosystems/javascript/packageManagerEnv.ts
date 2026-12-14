import { isProviderSecretEnvVar } from "../../providers/index.js";

/** Registry credentials and OIDC stay available. Forge provider credentials belong to the provider. */
export function packageManagerEnv(source: NodeJS.ProcessEnv = process.env) {
  const env = { ...source };
  for (const key of Object.keys(env)) {
    if (isProviderSecretEnvVar(key)) delete env[key];
  }
  return env;
}
