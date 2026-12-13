import { execFileSync } from "node:child_process";

type Branch = { ref: string; repo: { full_name: string } | null };
type Pull = {
  merged_at: string | null;
  merge_commit_sha: string | null;
  base: Branch;
  head: Branch;
};

export function releaseTarget(previous: string, version: string, sha: string, pulls: Pull[]) {
  if (previous === version) return "prepare";
  const merged = pulls.some(
    (pr) =>
      pr.merged_at &&
      pr.merge_commit_sha === sha &&
      pr.base.ref === "main" &&
      pr.head.ref === "deltra/release" &&
      pr.base.repo?.full_name === "bdbch/deltra" &&
      pr.head.repo?.full_name === "bdbch/deltra",
  );
  if (!merged) throw new Error("Expected a merged release PR for the version change.");
  return "publish";
}

if (import.meta.main) {
  const sha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  if (sha !== process.env.GITHUB_SHA) throw new Error("Unexpected checkout.");
  const previous = JSON.parse(
    execFileSync("git", ["show", "HEAD^1:package.json"], { encoding: "utf8" }),
  ).version;
  const { version } = await Bun.file("package.json").json();
  const pulls =
    previous === version
      ? []
      : JSON.parse(
          execFileSync("gh", ["api", "repos/bdbch/deltra/commits/" + sha + "/pulls"], {
            encoding: "utf8",
          }),
        );
  console.log("target=" + releaseTarget(previous, version, sha, pulls));
}
