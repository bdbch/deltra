import { spawnSync } from "node:child_process";
export function git(
  cwd: string,
  ...input: [string | { index: string; data?: Buffer }, ...string[]]
) {
  const opts = typeof input[0] === "string" ? undefined : input[0];
  const args = input.slice(opts ? 1 : 0) as string[];
  const result = spawnSync("git", args, {
    cwd,
    input: opts?.data,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    env: {
      ...process.env,
      ...(opts ? { GIT_INDEX_FILE: opts.index } : {}),
      GIT_OPTIONAL_LOCKS: "0",
      GIT_TERMINAL_PROMPT: "0",
    },
  });
  if (result.status !== 0)
    throw new Error(
      "git " +
        args[0] +
        " failed. " +
        (result.stderr?.trim().replace(/https?:\/\/\S+@/g, "[redacted]@") ||
          result.error?.message ||
          "Check the repository and ref."),
    );
  return result.stdout;
}
