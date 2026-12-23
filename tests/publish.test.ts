import { test, expect } from "bun:test";
import { project } from "./project.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";
import { publish } from "../src/publish/publish.js";
import { nativeRegistry } from "../src/publish/registry.js";
import type { Registry } from "../src/publish/registry.js";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { spawnSync } from "cross-spawn";

test("skip private packages, preview, then retry after a dependency succeeds", async () => {
  const { root } = project({
    "deltra.yaml": { groups: { default: { packages: ["**"] } } },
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
    "deltra.yaml": { groups: { default: { packages: ["**"] } } },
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
      "deltra.yaml": { groups: { default: { packages: ["example"] } } },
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
      "deltra.yaml": {
        publish: { tool: "npm" },
        groups: { default: { packages: ["@deltra-test/local-fixture"] } },
      },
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

test("npm cannot pack catalog references from an npm manifest", async () => {
  const { root } = project({
    "deltra.yaml": { groups: { default: { packages: ["example"] } } },
    "package.json": {
      name: "example",
      version: "1.0.0",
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

test("reject provenance on publishers that do not support it and allow package-level opt-out", async () => {
  const noopRegistry: Registry = {
    async inspect() {
      return { versions: [], tags: {}, registry: "local" };
    },
    async write() {},
  };
  const projectEnabled = project({
    "deltra.yaml": {
      publish: { provenance: true },
      groups: { default: { packages: ["example"] } },
    },
    "package.json": {
      name: "example",
      version: "1.0.0",
      packageManager: "bun@1.4.0",
    },
  });
  await expect(publish(readProject(projectEnabled.root), noopRegistry, false, 1)).rejects.toThrow(
    "Provenance",
  );
  const packageEnabled = project({
    "deltra.yaml": { groups: { default: { packages: ["example"] } } },
    "package.json": {
      name: "example",
      version: "1.0.0",
      packageManager: "bun@1.4.0",
      publishConfig: { provenance: true },
    },
  });
  await expect(publish(readProject(packageEnabled.root), noopRegistry, false, 1)).rejects.toThrow(
    "Provenance",
  );
  const packageOptOut = project({
    "deltra.yaml": {
      publish: { provenance: true },
      groups: { default: { packages: ["example"] } },
    },
    "package.json": {
      name: "example",
      version: "1.0.0",
      packageManager: "bun@1.4.0",
      publishConfig: { provenance: false },
    },
  });
  await expect(
    publish(readProject(packageOptOut.root), noopRegistry, true, 1),
  ).resolves.toMatchObject([{ action: "publish" }]);
});

test("pack workspace and catalog ranges before publishing with npm and surface registry errors", async () => {
  const docs = new Map<
    string,
    {
      name: string;
      versions: Record<string, { dependencies?: Record<string, string> }>;
      "dist-tags": Record<string, string>;
    }
  >();
  let rejectWrites = false;
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    const path = decodeURIComponent(req.url!.slice(1));
    if (req.method === "PUT") {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (rejectWrites) {
        res.writeHead(403);
        res.end(JSON.stringify({ error: "trusted publisher workflow mismatch" }));
        return;
      }
      const data = JSON.parse(body);
      if (req.url?.includes("/dist-tags/")) {
        const name = path.slice("-/package/".length).split("/dist-tags/")[0]!;
        const tag = path.split("/dist-tags/")[1]!;
        docs.get(name)!["dist-tags"][tag] = data;
      } else {
        docs.set(data.name, {
          name: data.name,
          versions: data.versions,
          "dist-tags": data["dist-tags"],
        });
      }
      res.writeHead(201);
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    const tags = "-/package/";
    const name = path.startsWith(tags) ? path.slice(tags.length).split("/dist-tags")[0]! : path;
    const doc = docs.get(name);
    res.writeHead(doc ? 200 : 404);
    res.end(
      JSON.stringify(
        doc ? (path.startsWith(tags) ? doc["dist-tags"] : doc) : { error: "not found" },
      ),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const host = "127.0.0.1:" + (server.address() as AddressInfo).port;
    const registry = "http://" + host + "/";
    const { root } = project({
      "deltra.yaml": {
        publish: { tool: "npm" },
        groups: { default: { packages: ["**"] } },
      },
      "package.json": {
        private: true,
        packageManager: "bun@1.4.0",
        workspaces: { packages: ["packages/*"], catalog: { "@deltra-test/util": "^1.2.0" } },
      },
      "packages/core/package.json": {
        name: "@deltra-test/core",
        version: "1.2.0",
        publishConfig: { registry, access: "public" },
      },
      "packages/util/package.json": {
        name: "@deltra-test/util",
        version: "1.2.0",
        publishConfig: { registry, access: "public" },
      },
      "packages/web/package.json": {
        name: "@deltra-test/web",
        version: "1.2.0",
        publishConfig: { registry, access: "public" },
        dependencies: { "@deltra-test/core": "workspace:^", "@deltra-test/util": "catalog:" },
      },
      ".npmrc":
        "registry=" +
        registry +
        "\n@deltra-test:registry=" +
        registry +
        "\n//" +
        host +
        "/:_authToken=test-only\nfetch-retries=0\n",
    });
    const install = spawnSync("bun", ["install", "--ignore-scripts"], {
      cwd: root,
      encoding: "utf8",
    });
    expect(install.status, install.stderr).toBe(0);
    const p = readProject(root);
    expect(p.tool).toBe("bun");
    expect(p.publisher).toBe("npm");
    const release = () => publish(p, nativeRegistry(p), false, 2);
    expect(await release()).toMatchObject([
      { name: "@deltra-test/core", action: "publish", tag: "latest" },
      { name: "@deltra-test/util", action: "publish", tag: "latest" },
      { name: "@deltra-test/web", action: "publish", tag: "latest" },
    ]);
    expect(docs.get("@deltra-test/web")?.versions["1.2.0"]?.dependencies).toEqual({
      "@deltra-test/core": "^1.2.0",
      "@deltra-test/util": "^1.2.0",
    });
    docs.get("@deltra-test/web")!["dist-tags"] = { next: "1.2.0" };
    rejectWrites = true;
    await expect(release()).rejects.toThrow("trusted publisher workflow mismatch");
    rejectWrites = false;
    expect(await release()).toMatchObject([
      { name: "@deltra-test/core", action: "skip" },
      { name: "@deltra-test/util", action: "skip" },
      { name: "@deltra-test/web", action: "tag", tag: "latest" },
    ]);
    expect(docs.get("@deltra-test/web")?.["dist-tags"]?.latest).toBe("1.2.0");
  } finally {
    server.close();
  }
}, 20000);
