import { test, expect } from "bun:test";
import { project } from "./project.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";
import { publish } from "../src/publish/publish.js";
import { nativeRegistry } from "../src/publish/registry.js";
import type { Registry } from "../src/publish/registry.js";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";

test("skip private packages, preview, then retry after a dependency succeeds", async () => {
  const { root } = project({
    "package.json": { private: true, workspaces: ["packages/*"] },
    "packages/editor/package.json": {
      name: "editor",
      version: "2.0.0-beta.0",
      dependencies: { core: "1.0.0" },
    },
    "packages/lib/package.json": { name: "core", version: "1.0.0" },
    "packages/test/package.json": { name: "test", private: true, version: "1.0.0" },
  });
  const p = readProject(root);
  let fail = true;
  const writes: string[] = [];
  const registry: Registry = {
    async inspect(pkg) {
      expect(pkg.name).not.toBe("test");
      const done = writes.includes(pkg.name);
      return {
        versions: done ? [pkg.version] : [],
        tags: { latest: pkg.version },
        registry: "local",
      };
    },
    async write(pkg) {
      if (pkg.name === "editor" && fail) throw new Error("interrupted");
      writes.push(pkg.name);
    },
  };
  expect(await publish(p, registry, true, 2)).toMatchObject([{ tag: "beta" }, { tag: "latest" }]);
  expect(writes).toEqual([]);
  await expect(publish(p, registry, false, 2)).rejects.toThrow("interrupted");
  expect(writes).toEqual(["core"]);
  fail = false;
  await publish(p, registry, false, 2);
  expect(writes).toEqual(["core", "editor"]);
  await expect(publish(p, registry, true, 2, "latest")).rejects.toThrow("Unsafe");
});
test("block cycles before writing", async () => {
  const { root } = project({
    "package.json": { private: true, workspaces: ["*"] },
    "a/package.json": { name: "a", version: "1.0.0", dependencies: { b: "1.0.0" } },
    "b/package.json": { name: "b", version: "1.0.0", dependencies: { a: "1.0.0" } },
  });
  await expect(
    publish(
      readProject(root),
      {
        async inspect() {
          return { tags: {}, versions: [], registry: "local" };
        },
        async write() {
          throw new Error("Unexpected write");
        },
      },
      false,
      1,
    ),
  ).rejects.toThrow("cycle");
});
test("npm metadata distinguishes existing versions, missing packages and auth failures", async () => {
  let code = 200;
  const server = createServer((req, res) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify(
        code === 200
          ? {
              name: "example",
              "dist-tags": { latest: "1.0.0" },
              versions: { "1.0.0": { name: "example", version: "1.0.0" } },
            }
          : { error: "test" },
      ),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const registry = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/";
    const { root } = project({
      "package.json": { name: "example", version: "1.0.0", publishConfig: { registry } },
    });
    const p = readProject(root);
    const inspect = () => publish(p, nativeRegistry(p), true, 1);
    expect(await inspect()).toMatchObject([{ action: "skip" }]);
    code = 404;
    await expect(inspect()).resolves.toMatchObject([{ action: "publish" }]);
    code = 401;
    await expect(inspect()).rejects.toThrow("lookup failed");
  } finally {
    server.close();
  }
}, 15000);
test("publish a prerelease to a local registry and reconcile the next run", async () => {
  let document: Record<string, unknown> | undefined;
  let uploads = 0;
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method === "PUT") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const data = JSON.parse(body);
      if (req.url?.includes("/dist-tags/")) {
        document!["dist-tags"] = { alpha: data };
      } else {
        document = { name: data.name, versions: data.versions, "dist-tags": data["dist-tags"] };
        uploads++;
      }
      res.writeHead(201);
      res.end(JSON.stringify({ ok: true }));
    } else {
      res.writeHead(document ? 200 : 404);
      res.end(
        JSON.stringify(
          (req.url?.includes("/dist-tags") ? document?.["dist-tags"] : document) ?? {
            error: "not found",
          },
        ),
      );
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const host = "127.0.0.1:" + (server.address() as AddressInfo).port;
    const registry = "http://" + host + "/";
    const { root } = project({
      "package.json": {
        packageManager: "bun@1.4.0",
        name: "@deltra-test/local-fixture",
        version: "2.0.0-alpha.0",
        publishConfig: { registry },
      },
      "deltra.yaml": { publish: { tool: "npm" } },
      ".npmrc":
        "@deltra-test:registry=http://127.0.0.1:1/\nregistry=" +
        registry +
        "\n//" +
        host +
        "/:_authToken=test-only\nfetch-retries=0\n",
    });
    const p = readProject(root);
    expect(p.tool).toBe("bun");
    expect(p.publisher).toBe("npm");
    const release = () => publish(p, nativeRegistry(p), false, 1);
    expect(await release()).toMatchObject([{ action: "publish", tag: "alpha" }]);
    expect(document?.["dist-tags"]).toEqual({ alpha: "2.0.0-alpha.0" });
    expect(await release()).toMatchObject([{ action: "skip" }]);
    document!["dist-tags"] = { next: "2.0.0-alpha.0" };
    expect(await release()).toMatchObject([{ action: "tag" }]);
    expect(document?.["dist-tags"]).toEqual({ alpha: "2.0.0-alpha.0" });
    expect(uploads).toBe(1);
  } finally {
    server.close();
  }
}, 15000);

test("npm cannot pack catalog references from a Bun manifest", async () => {
  const { root } = project({
    "deltra.yaml": { publish: { tool: "npm" } },
    "package.json": {
      name: "example",
      version: "1.0.0",
      packageManager: "bun@1.4.0",
      dependencies: { external: "catalog:" },
    },
  });
  const registry: Registry = {
    async inspect() {
      return { versions: [], tags: {}, registry: "local" };
    },
    async write() {
      throw new Error("Unexpected write");
    },
  };
  await expect(publish(readProject(root), registry, false, 1)).rejects.toThrow("catalog:");
});
