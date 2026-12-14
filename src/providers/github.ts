import { truncatePrBody } from "../changelog/formatReleasePr.js";
import { git } from "../git/git.js";
import { z } from "zod";
import type {
  MakeLatest,
  Provider,
  ProviderDefinition,
  ProviderFetch,
  ProviderOptions,
} from "./types.js";

export type { MakeLatest, Provider };

/** Create a GitHub git forge provider backed by the GitHub REST API. */
export function github(
  root: string,
  send: ProviderFetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
  options: ProviderOptions = {},
): Provider {
  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (!token) throw new Error("Set GH_TOKEN or GITHUB_TOKEN.");
  const remote = options.remote || "origin";
  const url = git(root, "remote", "get-url", remote).trim();
  const repo =
    env.GITHUB_REPOSITORY ?? url.replace(/\.git$/, "").match(/[:/]([\w.-]+\/[\w.-]+)$/)?.[1];
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo))
    throw new Error("Set GITHUB_REPOSITORY to owner/repository.");
  const api =
    (env.GITHUB_API_URL || options.url || "https://api.github.com").replace(/\/$/, "") +
    "/repos/" +
    repo;
  async function request(path: string, method = "GET", body?: unknown) {
    const response = await send(api + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "User-Agent": "deltra",
      },
      redirect: "error",
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
    });
    if (response.status === 404 && path.startsWith("/releases/tags/")) return null;
    if (!response.ok)
      throw new Error(
        "GitHub " +
          method +
          " " +
          path +
          " failed (HTTP " +
          response.status +
          "). Check repository permissions.",
      );
    return response.json();
  }
  return {
    async pull(base, branch, body, title = "Version packages") {
      const safeBody = truncatePrBody(body);
      const query = new URLSearchParams({
        base,
        head: repo!.split("/")[0] + ":" + branch,
        state: "open",
      });
      const existing = z
        .array(
          z.object({
            number: z.number(),
            title: z.string().optional(),
            body: z.string().nullable(),
            html_url: z.string(),
          }),
        )
        .parse(await request("/pulls?" + query))[0];
      if (existing?.body === safeBody && (existing.title === undefined || existing.title === title))
        return existing.html_url;
      const result = existing
        ? await request("/pulls/" + existing.number, "PATCH", { title, body: safeBody })
        : await request("/pulls", "POST", {
            base,
            head: branch,
            title,
            body: safeBody,
          });
      return z.object({ html_url: z.string() }).parse(result).html_url;
    },
    async release(tag, body, prerelease, sha, makeLatest = "false") {
      if (await request("/releases/tags/" + encodeURIComponent(tag))) return;
      await request("/releases", "POST", {
        tag_name: tag,
        target_commitish: sha,
        name: tag,
        body,
        prerelease,
        make_latest: prerelease ? "false" : makeLatest,
      });
    },
  };
}

/** Provider registration metadata for GitHub. */
export const githubProvider: ProviderDefinition<"github", ProviderOptions> = {
  name: "github",
  envSecrets: ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"],
  create: ({ root, options, send, env }) => github(root, send, env, options),
};
