import { test, expect } from "bun:test";
import { github } from "../src/providers/github.js";
import { project } from "./project.js";
import { git } from "../src/git/git.js";

test("GitHub creates once, updates changed notes and reuses an existing release", async () => {
  const { root } = project();
  git(root, "init", "-q");
  git(root, "remote", "add", "origin", "git@github.com:demo/project.git");
  const writes: string[] = [];
  const payloads: unknown[] = [];
  let body = "";
  let title = "";
  let published = false;
  const provider = github(
    root,
    async (url, options) => {
      expect(url).toStartWith("https://api.github.com/repos/demo/project/");
      if (options.method === "GET") {
        if (url.includes("/pulls?"))
          return Response.json(body ? [{ title, body, number: 4, html_url: "pr" }] : []);
        return Response.json({}, { status: published ? 200 : 404 });
      }
      const parsed = JSON.parse(String(options.body));
      writes.push(options.method + " " + new URL(url).pathname);
      payloads.push(parsed);
      if (url.endsWith("/releases")) published = true;
      else {
        body = parsed.body;
        title = parsed.title ?? title;
      }
      return Response.json({ html_url: "pr" });
    },
    { GH_TOKEN: "fake" },
  );
  for (const summary of ["v1", "v1", "v2"])
    expect(await provider.pull("main", "release", summary, "Version packages (core)")).toBe("pr");
  for (let i = 0; i < 2; i++) await provider.release("v1", "notes", false, "sha", "true");
  expect(writes).toEqual([
    "POST /repos/demo/project/pulls",
    "PATCH /repos/demo/project/pulls/4",
    "POST /repos/demo/project/releases",
  ]);
  expect(payloads[0]).toMatchObject({ title: "Version packages (core)", body: "v1" });
  expect(payloads[2]).toMatchObject({ tag_name: "v1", body: "notes", make_latest: "true" });
});
