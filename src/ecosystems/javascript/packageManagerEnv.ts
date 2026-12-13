/** Registry credentials and OIDC stay available. GitHub API tokens belong to the provider. */
export function packageManagerEnv(source: NodeJS.ProcessEnv = process.env) {
  const env = { ...source };
  for (const key of Object.keys(env))
    if (/^(GH_TOKEN|GITHUB_TOKEN|GH_ENTERPRISE_TOKEN|GITHUB_ENTERPRISE_TOKEN)$/i.test(key))
      delete env[key];
  return env;
}
