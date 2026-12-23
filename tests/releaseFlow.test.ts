import { test, expect } from "bun:test";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { project } from "./project.js";
import { git } from "../src/git/git.js";
import { planTags } from "../src/git/planTags.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";

test("release PR through merge, npm upload, Git tags and GitHub recovery on loopback", async () => {
  let open = false,
    body = "",
    pulls = 0,
    uploads = 0,
    releases = 0,
    fail = true;
  let metadata: unknown;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const path = req.url!;
    const send = (data: unknown, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (path.startsWith("/repos/")) {
      if (req.headers.authorization !== "Bearer fixture") return send({}, 403);
      if (path.includes("/pulls")) {
        if (req.method === "GET")
          return send(open ? [{ number: pulls, body, html_url: "local" }] : []);
        if (req.method === "POST") pulls++;
        open = true;
        body = JSON.parse(raw).body;
        return send({ html_url: "local" });
      }
      if (req.method === "GET") return send({}, releases ? 200 : 404);
      if (fail) return send({}, 503);
      releases++;
      return send({});
    }
    if (req.method === "PUT") {
      metadata = JSON.parse(raw);
      uploads++;
      return send({ ok: true }, 201);
    }
    return send(metadata ?? { error: "not found" }, metadata ? 200 : 404);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const host = "127.0.0.1:" + (server.address() as AddressInfo).port;
    const api = "http://" + host;
    const { root, write } = project({
      "package.json": {
        name: "deltra-local-flow",
        version: "1.0.0",
        publishConfig: { registry: api + "/" },
      },
      "deltra.yaml": { groups: { default: { packages: ["deltra-local-flow"] } } },
      ".npmrc": "registry=" + api + "/\n//" + host + "/:_authToken=test-only\nfetch-retries=0\n",
      ".deltra/a.md": "---\ndeltra-local-flow: patch\n---\nFix.",
    });
    const remote = project().root + "/remote.git";
    const run = (command: string, ...args: string[]) => git(root, command, ...args);
    run("init", "--bare", remote);
    run("init", "-b", "main");
    run("config", "user.name", "Test");
    run("config", "user.email", "test@example.com");
    run("config", "commit.gpgsign", "false");
    run("remote", "add", "origin", remote);
    const push = () => {
      run("add", ".");
      run("commit", "-qm", "Feature");
      run("push", "origin", "main");
    };
    push();
    async function cli(...args: string[]) {
      const proc = Bun.spawn(
        [
          process.execPath,
          "run",
          "--bun",
          fileURLToPath(new URL("../src/cli/index.ts", import.meta.url)),
          ...args,
          "--json",
        ],
        {
          cwd: root,
          env: {
            ...process.env,
            GH_TOKEN: "fixture",
            GITHUB_REPOSITORY: "demo/project",
            GITHUB_API_URL: api,
            CI: "true",
          },
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const data = JSON.parse(await new Response(proc.stdout).text());
      expect(await proc.exited).toBe(data.error ? 1 : 0);
      return data;
    }
    expect((await cli("release-pr")).url).toBe("local");
    expect((await cli("release-pr")).url).toBe("local");
    expect(pulls).toBe(1);
    write(".deltra/b.md", "---\ndeltra-local-flow: minor\n---\nFeature.");
    push();
    expect((await cli("release-pr")).url).toBe("local");
    expect(body).toContain("## Releases");
    expect(body).toContain("## Changelog");
    expect(body).toContain("1.1.0");
    expect(body).toContain("- Feature.");
    open = false;
    expect((await cli("release-pr")).url).toBe("local");
    expect(pulls).toBe(2);
    run("fetch", "origin", "deltra/release");
    run("merge", "--ff-only", "FETCH_HEAD");
    run("push", "origin", "main");
    expect((await cli("release-pr")).paths).toEqual([]);
    expect((await cli("publish", "--github", "--dry-run")).tags).toEqual(["v1.1.0"]);
    expect(uploads).toBe(0);
    expect((await cli("publish", "--github")).error).toContain("503");
    expect(uploads).toBe(1);
    expect(run("ls-remote", "--tags", "origin")).toContain("v1.1.0");
    fail = false;
    for (let i = 0; i < 2; i++)
      expect((await cli("publish", "--github")).packages[0].action).toBe("skip");
    expect([uploads, releases]).toEqual([1, 1]);
  } finally {
    server.close();
  }
}, 30000);

test("select GitHub release granularity and exclude version-only packages", () => {
  const { root, write } = project({
    "package.json": { private: true, workspaces: ["*"] },
    ...Object.fromEntries(
      ["a", "b", "c", "d"].map((name) => [name + "/package.json", { name, version: "1.0.0" }]),
    ),
  });
  git(root, "init", "-q");

  const remote = project().root + "/tags.git";
  git(root, "init", "--bare", remote);
  git(root, "remote", "add", "origin", remote);
  for (const [strategy, count] of [
    ["none", 0],
    ["package", 3],
    ["group", 2],
    ["project", 1],
  ] as const) {
    write("deltra.yaml", {
      groups: {
        pair: { packages: ["a", "b"] },
        rest: { packages: ["c", "d"] },
      },
      publish: { exclude: ["d"] },
      releases: { strategy },
    });
    git(root, "add", ".");
    git(
      root,
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "-qm",
      strategy,
    );
    const result = planTags(readProject(root), true);
    expect(result.releases).toHaveLength(count);
    expect(result.tags).not.toContain("d@1.0.0");
    if (strategy === "project" || strategy === "group") {
      const tag = result.releases[0]!.tag;
      git(root, "push", "origin", "HEAD~1:refs/tags/" + tag);
      expect(() => planTags(readProject(root), true)).toThrow("points to another commit");
    }
  }
});
