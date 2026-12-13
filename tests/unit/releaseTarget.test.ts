import { expect, test } from "bun:test";
import { releaseTarget } from "../../.github/scripts/releaseTarget.js";

const repo = { full_name: "bdbch/deltra" };
const pr = {
  merged_at: "2026-01-01",
  merge_commit_sha: "abc",
  base: { ref: "main", repo },
  head: { ref: "deltra/release", repo },
};

test("only a version bump on the exact release merge reaches npm", () => {
  expect(releaseTarget("1.0.0", "1.0.0", "abc", [])).toBe("prepare");
  expect(releaseTarget("1.0.0", "1.0.0", "abc", [pr])).toBe("prepare");
  expect(releaseTarget("1.0.0", "1.0.1", "abc", [pr])).toBe("publish");
  for (const pulls of [
    [],
    [{ ...pr, merged_at: null }],
    [{ ...pr, merge_commit_sha: "other" }],
    [{ ...pr, head: { ...pr.head, repo: { full_name: "fork/deltra" } } }],
    [{ ...pr, head: { ref: "feature", repo } }],
    [{ ...pr, base: { ref: "other", repo } }],
  ]) {
    expect(() => releaseTarget("1.0.0", "1.0.1", "abc", pulls)).toThrow("release PR");
  }
});
