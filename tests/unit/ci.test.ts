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
    workflow_call: null,
    push: { branches: ["deltra/release", "release/**"] },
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
  const binaries = workflow("publish").jobs.binaries;
  expect(binaries.needs).toBe("publish");
  expect(binaries.with.sha).toBe("${{ github.sha }}");
  expect(binaries.with.tag).toBe("${{ needs.publish.outputs.tag }}");
  expect(assets.on.workflow_call.inputs.sha.required).toBe(true);
  expect(assets.permissions.contents).toBe("read");
  expect(assets.jobs.attach.permissions.contents).toBe("write");
  expect(assets.jobs.attach.steps.at(-1).run).toContain("sha256sum --check");
});

test("only the publish job can request npm credentials after main CI", () => {
  const workflowFile = workflow("publish");
  const { ci, route, prepare, publish } = workflowFile.jobs;
  expect(workflowFile.on.push.branches).toEqual(["main"]);
  expect(ci.uses).toBe("./.github/workflows/ci.yml");
  expect(route.needs).toBe("ci");
  expect(route.if).toContain("github.ref == 'refs/heads/main'");
  expect(prepare.needs).toBe("route");
  expect(prepare.if).toBe("needs.route.outputs.target == 'prepare'");
  expect(publish.needs).toBe("route");
  expect(publish.if).toBe("needs.route.outputs.target == 'publish'");
  expect(publish.environment).toBe("npm");
  expect(publish.permissions["id-token"]).toBe("write");
  expect(prepare.permissions["id-token"]).toBeUndefined();
});
