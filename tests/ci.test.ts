import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
test("CI covers native and musl builds and limits write permissions to artifact upload", () => {
  const workflow = (name: string) =>
    parse(readFileSync(".github/workflows/" + name + ".yml", "utf8"));
  const ci = workflow("ci");
  expect(ci.jobs.binary.strategy.matrix.os).toHaveLength(6);
  expect(ci.jobs.binary.steps.some((step: { run?: string }) => step.run?.includes("alpine:"))).toBe(
    true,
  );
  expect(ci.jobs.node.strategy.matrix.version).toEqual([22, 24, 26]);
  const assets = workflow("binaries");
  expect(assets.permissions.contents).toBe("read");
  expect(assets.jobs.attach.permissions.contents).toBe("write");
  expect(assets.jobs.attach.steps.at(-1).run).toContain("sha256sum --check");
});
