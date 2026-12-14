import { z } from "zod";

/** Shared schema for HTTP(S) provider URLs, rejecting embedded credentials. */
export const providerUrlSchema = z.url({ protocol: /^https?$/ }).refine((value) => {
  const parsed = new URL(value);
  return !parsed.username && !parsed.password;
}, "Use a provider URL without embedded credentials.");

/** Extract protocol and host from an HTTPS, HTTP, SSH, git://, or SCP-style git remote URL. */
export function extractRemoteHost(remoteUrl: string): { protocol: string; host: string } | null {
  const trimmed = remoteUrl.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (!parsed.host) return null;
      return { protocol: parsed.protocol, host: parsed.host };
    } catch {
      return null;
    }
  }

  if (/^(?:ssh|git):\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (!parsed.hostname) return null;
      return { protocol: "https:", host: parsed.hostname };
    } catch {
      return null;
    }
  }

  // Reject other URL schemes (e.g. file://) and Windows drive paths (e.g. C:\repo.git).
  if (trimmed.includes("://") || /^[A-Za-z]:[\\/]/.test(trimmed)) return null;

  // SCP-style remote such as git@github.com:owner/repo.git
  const scp = trimmed.match(/^(?:[^@/\s]+@)?([^:/\s]+):/);
  if (scp?.[1]) return { protocol: "https:", host: scp[1] };

  return null;
}
