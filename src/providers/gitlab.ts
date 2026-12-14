import { truncatePrBody } from "../changelog/formatReleasePr.js";
import { git } from "../git/git.js";
import { z } from "zod";
import type { Provider, ProviderDefinition, ProviderFetch, ProviderOptions } from "./types.js";

const validProjectPath = /^(?:\d+|[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+)$/;

/** Extract a GitLab project path (including nested subgroups) from a Git remote URL. */
export function extractGitLabProject(remoteUrl: string): string | undefined {
  const trimmed = remoteUrl.trim();
  if (!trimmed) return undefined;
  let path: string | undefined;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      path = new URL(trimmed).pathname;
    } catch {
      return undefined;
    }
  } else {
    const ssh = trimmed.match(/^[^@]+@[^:]+:(.+)$/);
    path = ssh?.[1];
  }
  if (!path) return undefined;
  const normalized = path.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
  return validProjectPath.test(normalized) ? normalized : undefined;
}

/** Normalize a GitLab host or API URL to an API v4 base URL without a trailing slash. */
function normalizeApiBase(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, "");
  return cleaned.endsWith("/api/v4") ? cleaned : cleaned + "/api/v4";
}

/** Resolve the GitLab API v4 base URL from env overrides, config, or GitLab CI defaults. */
export function resolveGitLabApiUrl(env: NodeJS.ProcessEnv, configuredUrl?: string): string {
  if (env.GITLAB_API_URL) return env.GITLAB_API_URL.trim().replace(/\/+$/, "");
  if (env.GITLAB_URL) return normalizeApiBase(env.GITLAB_URL);
  if (configuredUrl) return normalizeApiBase(configuredUrl);
  if (env.CI_API_V4_URL) return env.CI_API_V4_URL.trim().replace(/\/+$/, "");
  if (env.CI_SERVER_URL) return normalizeApiBase(env.CI_SERVER_URL);
  return "https://gitlab.com/api/v4";
}

/** Create a GitLab git forge provider backed by the GitLab REST API v4. */
export function gitlab(
  root: string,
  send: ProviderFetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
  options: ProviderOptions = {},
): Provider {
  const privateToken = env.GITLAB_TOKEN;
  const jobToken = env.CI_JOB_TOKEN;
  if (!privateToken && !jobToken) throw new Error("Set GITLAB_TOKEN or CI_JOB_TOKEN.");

  const remote = options.remote || "origin";
  const envProject = env.GITLAB_PROJECT || env.CI_PROJECT_PATH || env.CI_PROJECT_ID;
  const project =
    envProject?.trim() || extractGitLabProject(git(root, "remote", "get-url", remote).trim());
  if (!project || !validProjectPath.test(project)) {
    throw new Error("Set GITLAB_PROJECT or CI_PROJECT_PATH to group/project.");
  }

  const api = resolveGitLabApiUrl(env, options.url) + "/projects/" + encodeURIComponent(project);
  const authHeader: Record<string, string> = privateToken
    ? { "PRIVATE-TOKEN": privateToken }
    : { "JOB-TOKEN": jobToken! };

  async function request(path: string, method = "GET", body?: unknown) {
    const response = await send(api + path, {
      method,
      headers: {
        ...authHeader,
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "deltra",
      },
      redirect: "error",
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
    });
    if (response.status === 404 && path.startsWith("/releases/")) return null;
    if (!response.ok) {
      throw new Error(
        "GitLab " +
          method +
          " " +
          path +
          " failed (HTTP " +
          response.status +
          "). Check project permissions.",
      );
    }
    return response.json();
  }

  function validatePull() {
    if (!privateToken)
      throw new Error("Set GITLAB_TOKEN to create or update GitLab merge requests.");
  }

  return {
    validatePull,
    async pull(base, branch, body, title = "Version packages") {
      validatePull();
      const safeBody = truncatePrBody(body);
      const query = new URLSearchParams({
        state: "opened",
        source_branch: branch,
        target_branch: base,
      });
      const existing = z
        .array(
          z.object({
            iid: z.number(),
            source_project_id: z.number().nullable(),
            target_project_id: z.number(),
            title: z.string().optional(),
            description: z.string().nullable(),
            web_url: z.string(),
          }),
        )
        .parse(await request("/merge_requests?" + query))
        .find((mr) => mr.source_project_id === mr.target_project_id);
      if (
        existing?.description === safeBody &&
        (existing.title === undefined || existing.title === title)
      ) {
        return existing.web_url;
      }
      const result = existing
        ? await request("/merge_requests/" + existing.iid, "PUT", {
            title,
            description: safeBody,
          })
        : await request("/merge_requests", "POST", {
            source_branch: branch,
            target_branch: base,
            title,
            description: safeBody,
          });
      return z.object({ web_url: z.string() }).parse(result).web_url;
    },
    async release(tag, body, _prerelease, sha) {
      if (await request("/releases/" + encodeURIComponent(tag))) return;
      await request("/releases", "POST", {
        tag_name: tag,
        name: tag,
        description: body,
        ref: sha,
      });
    },
  };
}

/** Provider registration metadata for GitLab. */
export const gitlabProvider: ProviderDefinition<"gitlab", ProviderOptions> = {
  name: "gitlab",
  envSecrets: ["GITLAB_TOKEN", "GL_TOKEN", "CI_JOB_TOKEN"],
  create: ({ root, options, send, env }) => gitlab(root, send, env, options),
};
