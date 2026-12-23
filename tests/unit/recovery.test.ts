import { test, expect } from "bun:test";
import { project } from "../project.js";
import { publish } from "../../src/publish/publish.js";
import { readProject } from "../../src/ecosystems/javascript/readProject.js";
import { withPublishLock } from "../../src/publish/withPublishLock.js";

test("overlapping runs cannot both publish, and failures release the lock", async () => {
  const { root } = project();
  await expect(
    withPublishLock(root, async () => {
      await expect(withPublishLock(root, async () => 1)).rejects.toThrow("Another publish");
      throw Error("interrupted");
    }),
  ).rejects.toThrow("interrupted");
  expect(await withPublishLock(root, async () => 2)).toBe(2);
});

test.each(["timeout", "401", "403", "503", "connection reset"])(
  "retry after %s with two registries",
  async (error) => {
    const { root } = project({
      "deltra.yaml": { groups: { default: { packages: ["**"] } } },
      "package.json": { private: true, workspaces: ["*"] },
      "a/package.json": { name: "a", version: "1.0.0" },
      "b/package.json": { name: "b", version: "2.0.0", dependencies: { a: "1.0.0" } },
    });
    const p = readProject(root);
    const writes: string[] = [];
    let fail = true;
    const run = () =>
      publish(
        p,
        {
          inspect: async (pkg) => ({
            registry: "https://" + pkg.name + ".invalid/",
            versions: writes.includes(pkg.name) ? [pkg.version] : [],
            tags: { latest: pkg.version },
          }),
          write: async (pkg, registry) => {
            expect(registry).toBe("https://" + pkg.name + ".invalid/");
            writes.push(pkg.name);
            if (fail) throw Error(error);
          },
        },
        false,
        4,
      );
    await expect(run()).rejects.toThrow(error);
    expect(writes).toEqual(["a"]);
    fail = false;
    await run();
    expect(writes).toEqual(["a", "b"]);
  },
);

test("block a tag downgrade and reject a prerelease on latest before writing", async () => {
  for (const version of ["1.0.0", "2.0.0-rc.1"]) {
    const { root } = project({
      "deltra.yaml": { groups: { default: { packages: ["example"] } } },
      "package.json": { name: "example", version },
    });
    await expect(
      publish(
        readProject(root),
        {
          inspect: async () => ({
            versions: ["3.0.0"],
            tags: { latest: "3.0.0" },
            registry: "local",
          }),
          write: async () => {
            throw Error("write");
          },
        },
        false,
        1,
        "latest",
      ),
    ).rejects.toThrow(/backwards|Unsafe/);
  }
});
