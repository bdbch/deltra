import { expect, test } from "bun:test";
import { cli } from "./cli.js";
import { project } from "./project.js";
import { git } from "../src/git/git.js";
import { readIntents } from "../src/deltrafiles/readIntents.js";
import { readProject } from "../src/ecosystems/javascript/readProject.js";

test("check covers untracked files, rejects old waivers and accepts new ones", () => {
  const { root, write } = project({ ".deltra/old.md": "---\n---\n" });
  git(root, "init", "-q");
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
    "Initial",
  );
  const check = () => cli(root, "check", "--since", "HEAD");
  write("deltra.yaml", {
    changedFilePatterns: ["**/*.js", "!**/*.test.js"],
    groups: { default: { packages: ["example"] } },
  });
  write("notes.md", "text");
  write("index.test.js", "");
  expect(check().status).toBe(0);
  write("index.js", "");
  write(".deltra/old.md", "---\n---\nOld waiver");
  expect(check().stderr).toContain("example");
  expect(cli(root, "add", "--empty", "--dry-run").status).toBe(0);
  expect(check().status).toBe(1);
  expect(cli(root, "add", "--empty").status).toBe(0);
  expect(check().status).toBe(0);
  write(".deltra/bad.md", "");
  expect(check().status).toBe(1);
});
test("add selects groups, quotes scoped names and preserves Markdown", () => {
  const { root } = project({
    "package.json": { name: "@demo/ui", version: "1.0.0" },
    "deltra.yaml": { groups: { ui: { packages: ["@demo/*"] } } },
  });
  const summary = "Fix **links**.\n\n---\nMore details.";
  const added = cli(
    root,
    "add",
    "--group",
    "ui",
    "--bump",
    "patch",
    "--summary",
    summary,
    "--json",
  );
  expect(added.status).toBe(0);
  expect(readIntents(readProject(root))).toMatchObject([
    { summary, changes: { "@demo/ui": "patch" } },
  ]);
});
