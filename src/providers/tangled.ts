import { z } from "zod";
import { truncatePrBody } from "../changelog/formatReleasePr.js";
import { git } from "../git/git.js";
import { providerUrlSchema } from "./remote.js";
import type { Provider, ProviderDefinition, ProviderFetch, ProviderOptions } from "./types.js";
import { connectTangled } from "./tangled/connectTangled.js";
import { findOpenPull } from "./tangled/findOpenPull.js";
import { parseTangledRepo } from "./tangled/parseTangledRepo.js";

/** Tangled-specific provider options accepted in deltra.yaml. */
export interface TangledProviderOptions extends ProviderOptions {
  /** Optional ATProto PDS base URL override (defaults to DID/handle discovery). */
  pdsUrl?: string;
}

const collection = "org.tangled.track.ticket";
const createdSchema = z.object({ uri: z.string(), cid: z.string() });

/** Open release PRs on Tangled. Publishing only needs Git access. */
export function tangled(
  root: string,
  send: ProviderFetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
  options: TangledProviderOptions = {},
): Provider {
  const remote = options.remote ?? "origin";
  const site = (env.TANGLED_URL || options.url || "https://tangled.org").replace(/\/$/, "");
  const api =
    env.TANGLED_API_URL?.replace(/\/$/, "") ||
    (site === "https://tangled.org" ? "https://api.tangled.org" : site);

  return {
    async pull(base, branch, body, title = "Version packages") {
      const handle = env.TANGLED_HANDLE?.trim();
      const password = env.TANGLED_APP_PASSWORD;
      if (!handle || !password) throw new Error("Set TANGLED_HANDLE and TANGLED_APP_PASSWORD.");
      const target = parseTangledRepo(
        env.TANGLED_REPOSITORY ?? git(root, "remote", "get-url", remote),
      );
      if (!target) throw new Error("Set TANGLED_REPOSITORY to owner/repository.");
      const pds = env.TANGLED_PDS_URL || options.pdsUrl;
      const client = await connectTangled(
        send,
        target,
        handle,
        password,
        api,
        pds && providerUrlSchema.parse(pds).replace(/\/$/, ""),
      );
      const { write, repoDid } = client;
      const existing = await findOpenPull(client, base, branch);
      const baseOid = git(root, "rev-parse", "HEAD").trim();
      const head = git(root, "ls-remote", "--heads", remote, "refs/heads/" + branch).split("\t")[0];
      if (!head) throw new Error(`Missing release branch ${remote}/${branch}.`);
      const text = truncatePrBody(body);
      const prose = {
        title: { $type: "org.tangled.markup.markdown#inline", text: title },
        body: text.trim() ? { $type: "org.tangled.markup.markdown", text } : undefined,
      };
      const ticket =
        existing?.pull ??
        createdSchema.parse(
          await write("com.atproto.repo.createRecord", {
            collection,
            record: {
              $type: collection,
              ...prose,
              state: "open",
              targetBranch: base,
              createdAt: new Date().toISOString(),
            },
          }),
        );
      const rkey = ticket.uri.split("/").at(-1)!;
      if (
        existing &&
        (existing.pull.value.title.text !== title ||
          (existing.pull.value.body?.text ?? "") !== text)
      ) {
        if (!ticket.cid) throw new Error("Cannot update a Tangled pull request without its CID.");
        await write("com.atproto.repo.putRecord", {
          collection,
          rkey,
          swapRecord: ticket.cid,
          record: { ...existing.pull.value, ...prose },
        });
      }
      if (existing?.patch.head.oid !== head || existing.patch.base.oid !== baseOid) {
        try {
          await write("org.tangled.review.submitPatch", {
            patch: {
              ticket: rkey,
              base: { oid: baseOid },
              head: { oid: head },
              sourceRepo: repoDid,
              sourceBranch: branch,
            },
          });
        } catch (error) {
          if (!existing)
            await write("com.atproto.repo.deleteRecord", {
              collection,
              rkey,
              swapRecord: ticket.cid,
            }).catch(() => {});
          throw error;
        }
      }
      return `${site}/${target.owner}/${target.repo}/pulls/${rkey}`;
    },
    async release() {
      // The publish command already pushed the Git tags.
    },
  };
}

/** Provider registration metadata for Tangled. */
export const tangledProvider: ProviderDefinition<"tangled", TangledProviderOptions> = {
  name: "tangled",
  envSecrets: ["TANGLED_APP_PASSWORD"],
  configFields: {
    pdsUrl: providerUrlSchema.optional(),
  },
  create: ({ root, options, send, env }) => tangled(root, send, env, options),
};
