import { spawnSync } from "node:child_process";
export function git(cwd: string, ...args: string[]) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" },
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
