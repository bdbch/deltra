/** Parsed owner (handle or DID) and repository name for a Tangled remote. */
export interface TangledRepoRef {
  owner: string;
  repo: string;
}

/**
 * Parse a Tangled owner/repository pair from an explicit repository string or a Git remote URL.
 * Supports `owner/repo`, `@owner/repo`, `did:plc:.../repo`, SSH SCP-like URLs, `ssh://`, and `https://`.
 */
export function parseTangledRepo(input: string): TangledRepoRef | null {
  const trimmed = input
    .trim()
    .replace(/\/+$/, "")
    .replace(/\.git$/, "");
  if (!trimmed) return null;

  let path = trimmed;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      path = new URL(trimmed).pathname.replace(/^\/+/, "");
    } catch {
      return null;
    }
  } else if (/^[^/]+@[^/:]+:/.test(trimmed)) {
    // SCP-like SSH syntax: git@tangled.org:owner/repo or git@tangled.org:did:plc:xxx/repo
    const colon = trimmed.indexOf(":");
    path = trimmed.slice(colon + 1).replace(/^\/+/, "");
  }

  const slash = path.lastIndexOf("/");
  if (slash <= 0 || slash === path.length - 1) return null;

  const rawOwner = path.slice(0, slash);
  const repo = path.slice(slash + 1);
  if (rawOwner.includes("/")) return null;

  const owner = rawOwner.replace(/^@/, "");
  if (!owner || !/^[\w.-]+$/.test(repo)) return null;
  if (!/^did:[a-z0-9]+:[A-Za-z0-9._:%-]+$/.test(owner) && !/^[\w.-]+$/.test(owner)) return null;

  return { owner, repo };
}
