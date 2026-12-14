import { z } from "zod";
import type { ProviderFetch } from "../types.js";
import { providerUrlSchema } from "../remote.js";
import type { TangledRepoRef } from "./parseTangledRepo.js";

const REQUEST_TIMEOUT_MS = 30000;
const sessionSchema = z.object({
  accessJwt: z.string(),
  did: z.string(),
  handle: z.string().optional(),
});
const repoSchema = z.object({
  uri: z.string().regex(/^at:\/\/did:[^/]+\/org\.tangled\.repo\.manifest\/self$/),
  knot: z.string().regex(/^[a-z0-9.-]+(:\d+)?$/i),
});
const didDocumentSchema = z.object({
  service: z
    .array(
      z.object({
        id: z.string(),
        type: z.string().optional(),
        serviceEndpoint: z.string(),
      }),
    )
    .optional(),
});

const resolveHandleSchema = z.object({
  did: z.string(),
});

/** Keep the account session on the PDS. Each knot write gets its own scoped token. */
export async function connectTangled(
  send: ProviderFetch,
  { owner, repo }: TangledRepoRef,
  handle: string,
  password: string,
  api: string,
  configuredPds?: string,
) {
  async function request(url: string, init: RequestInit = {}): Promise<unknown> {
    const response = await send(url, {
      method: "GET",
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok)
      throw new Error(`Tangled ${new URL(url).pathname} failed (HTTP ${response.status}).`);
    return response.json();
  }

  async function resolveDid(identifier: string) {
    if (identifier.startsWith("did:")) return identifier;
    const query = new URLSearchParams({ handle: identifier });
    const service = configuredPds || "https://public.api.bsky.app";
    return resolveHandleSchema.parse(
      await request(`${service}/xrpc/com.atproto.identity.resolveHandle?${query}`),
    ).did;
  }

  async function discoverPds() {
    const did = await resolveDid(handle);
    const url = did.startsWith("did:plc:")
      ? "https://plc.directory/" + encodeURIComponent(did)
      : /^did:web:[\w.-]+$/.test(did)
        ? "https://" + did.slice(8) + "/.well-known/did.json"
        : undefined;
    if (!url) throw new Error("Set TANGLED_PDS_URL for this DID.");
    const doc = didDocumentSchema.parse(await request(url));
    const endpoint = doc.service?.find(
      (service) => service.id === "#atproto_pds" || service.type === "AtprotoPersonalDataServer",
    )?.serviceEndpoint;
    if (!endpoint?.startsWith("https://"))
      throw new Error("No HTTPS PDS found. Set TANGLED_PDS_URL.");
    return providerUrlSchema.parse(endpoint).replace(/\/$/, "");
  }

  const pds = configuredPds || (await discoverPds());
  const session = sessionSchema.parse(
    await request(pds + "/xrpc/com.atproto.server.createSession", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: handle, password }),
    }),
  );
  function query(method: string, params: Record<string, string>) {
    return request(`${api}/xrpc/${method}?${new URLSearchParams(params)}`);
  }
  const ownerDid =
    owner === handle || owner === session.handle ? session.did : await resolveDid(owner);
  const target = repoSchema.parse(
    await query("org.tangled.repo.getRepoByName", { owner: ownerDid, name: repo }),
  );
  const repoDid = target.uri.split("/")[2]!;
  const service = new URL(api);
  const knot = service.host === target.knot ? service.origin : "https://" + target.knot;

  async function write(method: string, input: Record<string, unknown>) {
    const params = new URLSearchParams({ aud: repoDid, lxm: method });
    const { token } = z.object({ token: z.string() }).parse(
      await request(`${pds}/xrpc/com.atproto.server.getServiceAuth?${params}`, {
        headers: { Authorization: "Bearer " + session.accessJwt },
      }),
    );
    return request(`${knot}/xrpc/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ repo: repoDid, ...input }),
    });
  }
  return { query, write, repoDid, author: session.did };
}
