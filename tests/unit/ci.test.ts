import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
const workflow = (name: string) =>
  parse(readFileSync(".github/workflows/" + name + ".yml", "utf8"));

test("PRs run one fast job and full CI only runs on main and release branches", () => {
  const pr = workflow("pr");
  expect(pr.on).toBe("pull_request");
  expect(pr.concurrency["cancel-in-progress"]).toBe(true);
  expect(Object.keys(pr.jobs)).toEqual(["check"]);
  expect(pr.jobs.check.steps.map((step: { run?: string }) => step.run).filter(Boolean)).toEqual([
    "bun install --frozen-lockfile --ignore-scripts",
    "bun run lint",
    "bun run format:check",
    "bun run test:unit",
  ]);
  expect(workflow("ci").on).toEqual({
    push: { branches: ["main", "deltra/release", "release/**"] },
  });
});

test("CI covers native and musl builds and limits write permissions to artifact upload", () => {
  const ci = workflow("ci");
  expect(ci.jobs.binary.strategy.matrix.os).toHaveLength(6);
  const alpine = ci.jobs.binary.steps.find((step: { run?: string }) =>
    step.run?.includes("alpine:"),
  );
  expect(alpine.run).toContain("apk add --no-cache libstdc++");
  expect(ci.jobs.node.strategy.matrix.version).toEqual([22, 24, 26]);
  const assets = workflow("binaries");
  expect(assets.permissions.contents).toBe("read");
  expect(assets.jobs.attach.permissions.contents).toBe("write");
  expect(assets.jobs.attach.steps.at(-1).run).toContain("sha256sum --check");
});
