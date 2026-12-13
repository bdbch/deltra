import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "cross-spawn";
import { publish } from "../src/publish/publish.js";
import { nativeRegistry } from "../src/publish/registry.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";

type Metadata = {
  name: string;
  versions: Record<string, { dependencies?: Record<string, string> }>;
  "dist-tags": Record<string, string>;
};
const docs = new Map<string, Metadata>();
const uploads: string[] = [];
const server = createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  const path = decodeURIComponent(req.url!.slice(1));
  if (req.method === "PUT") {
    let body = "";
    for await (const chunk of req) body += chunk;
    const data: Metadata = JSON.parse(body);
    uploads.push(data.name);
    docs.set(data.name, data);
    res.writeHead(201);
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  const tags = "-/package/";
  const name = path.startsWith(tags) ? path.slice(tags.length).split("/dist-tags")[0]! : path;
  const doc = docs.get(name);
  res.writeHead(doc ? 200 : 404);
  res.end(
    JSON.stringify(doc ? (path.startsWith(tags) ? doc["dist-tags"] : doc) : { error: "not found" }),
  );
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const host = "127.0.0.1:" + (server.address() as AddressInfo).port;
const registry = "http://" + host + "/";
const tools = process.argv.slice(2);
try {
  for (const tool of tools.length ? tools : ["npm", "pnpm", "yarn", "bun"]) {
    docs.clear();
    uploads.length = 0;
    const root = mkdtempSync(join(tmpdir(), "deltra-registry-"));
    try {
      const run = (...args: string[]) => {
        const result = spawnSync(tool, args, { cwd: root, encoding: "utf8", timeout: 60000 });
        assert.equal(result.status, 0, result.stderr + result.stdout);
        return result.stdout.trim().split("\n").at(-1);
      };
      const version = run("--version");
      console.log("Testing", tool, version);
      const write = (file: string, data: unknown) =>
        writeFileSync(join(root, file), typeof data === "string" ? data : JSON.stringify(data));
      write(
        ".npmrc",
        "registry=" +
          registry +
          "\n@deltra-local:registry=" +
          registry +
          "\n//" +
          host +
          "/:_authToken=test-only\nfetch-retries=0\n",
      );
      write("package.json", {
        name: "fixture",
        private: true,
        ...(tool === "npm" ? {} : { packageManager: tool + "@" + version }),
        workspaces: ["packages/*"],
      });
      if (tool === "pnpm") write("pnpm-workspace.yaml", { packages: ["packages/*"] });
      if (tool === "yarn")
        write(".yarnrc.yml", {
          npmRegistryServer: registry,
          npmPublishRegistry: registry,
          npmAuthToken: "test-only",
          unsafeHttpWhitelist: ["127.0.0.1"],
          enableImmutableInstalls: false,
          enableTelemetry: false,
        });
      const core = "@deltra-local/core",
        web = "@deltra-local/web";
      for (const name of [core, web]) {
        const dir = "packages/" + name.split("/")[1];
        mkdirSync(join(root, dir), { recursive: true });
        write(dir + "/package.json", {
          name,
          version: "1.0.0-beta.0",
          publishConfig: { registry, access: "public" },
          ...(name === web
            ? { dependencies: { [core]: tool === "npm" ? "1.0.0-beta.0" : "workspace:*" } }
            : {}),
        });
      }
      if (tool === "yarn") run("install");
      else if (tool !== "npm") run("install", "--ignore-scripts");
      const project = readProject(root);
      const release = (dry: boolean) => publish(project, nativeRegistry(project), dry, 2);
      assert.equal((await release(true)).length, 2);
      assert.equal(uploads.length, 0);
      await release(false);
      assert.deepEqual(uploads, [core, web]);
      assert.equal(docs.get(web)?.versions["1.0.0-beta.0"]?.dependencies?.[core], "1.0.0-beta.0");
      assert.deepEqual(docs.get(web)?.["dist-tags"], { beta: "1.0.0-beta.0" });
      assert.deepEqual(
        (await release(false)).map((r) => r.action),
        ["skip", "skip"],
      );
      assert.equal(uploads.length, 2);
      if (tool !== "npm") {
        docs.clear();
        uploads.length = 0;
        write("deltra.yaml", "publish:\n  tool: npm\n");
        const npmProject = readProject(root);
        assert.equal(npmProject.publisher, "npm");
        await publish(npmProject, nativeRegistry(npmProject), false, 2);
        assert.deepEqual(uploads, [core, web]);
        assert.equal(docs.get(web)?.versions["1.0.0-beta.0"]?.dependencies?.[core], "1.0.0-beta.0");
        assert.deepEqual(docs.get(web)?.["dist-tags"], { beta: "1.0.0-beta.0" });
      }
      console.log(tool + " " + version + " passed");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
} finally {
  server.close();
}
