import { test, expect } from "bun:test";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import {
  formatReleasePr,
  maxPrBodyLength,
  truncatePrBody,
} from "../src/changelog/formatReleasePr.js";
import type { ReleasePrContext } from "../src/changelog/formatter.js";
import { project } from "./project.js";
import { cli } from "./cli.js";
import { git } from "../src/git/git.js";

test("formats a single-package prerelease PR with full multiline changelog", () => {
  const body = formatReleasePr({
    schemaVersion: 1,
    date: "2026-12-13",
    monorepo: false,
    base: "main",
    branch: "deltra/release",
    releases: [
      {
        name: "@deltra/cli",
        oldVersion: "0.1.0-alpha.0",
        newVersion: "0.1.0-alpha.1",
        channel: "alpha",
        publishable: true,
        reasons: ["npm-publisher.md (patch)"],
        entries: [
          {
            id: "npm-publisher.md",
            type: "patch",
            summary: "Set `publish.tool` to `npm`.\n\nSupports trusted publishing.",
          },
        ],
        updates: [],
        changelog: "- Set `publish.tool` to `npm`.\n\n  Supports trusted publishing.",
      },
    ],
    edits: [],
    consumed: ["npm-publisher.md"],
  });

  expect(body).not.toContain("### Group");
  expect(body).not.toContain("### Ungrouped");
  expect(body).toContain(
    "| `@deltra/cli` | `0.1.0-alpha.0` → `0.1.0-alpha.1` | `patch (alpha)` | `npm-publisher.md` (patch) |",
  );
  expect(body).toContain("### `@deltra/cli` `0.1.0-alpha.1`");
  expect(body).toContain("Supports trusted publishing.");
  expect(body).toContain("<summary>Consumed deltrafiles (1)</summary>");
});

test("formats a monorepo PR grouped by release groups, channels, private packages and extra edits", () => {
  const body = formatReleasePr({
    schemaVersion: 1,
    date: "2026-12-13",
    monorepo: true,
    base: "main",
    branch: "deltra/release",
    releases: [
      {
        name: "@demo/core",
        oldVersion: "2.5.0",
        newVersion: "3.0.0-alpha.0",
        channel: "alpha",
        publishable: true,
        group: { name: "core", versioning: "fixed" },
        reasons: ["breaking.md (major)", "fixed group core"],
        entries: [{ id: "breaking.md", type: "major", summary: "Remove deprecated API." }],
        updates: [],
        changelog: "- Remove deprecated API.",
      },
      {
        name: "@demo/react",
        oldVersion: "2.5.0",
        newVersion: "3.0.0-alpha.0",
        channel: "alpha",
        publishable: false,
        group: { name: "core", versioning: "fixed" },
        reasons: ["fixed group core", "dependencies: @demo/core"],
        entries: [],
        updates: [
          {
            name: "@demo/core",
            version: "3.0.0-alpha.0",
            section: "dependencies",
            from: "workspace:^",
            to: "workspace:^",
          },
        ],
        changelog: "- Update @demo/core to 3.0.0-alpha.0.",
      },
      {
        name: "@demo/extension",
        oldVersion: "1.0.0",
        newVersion: "1.1.0",
        channel: null,
        publishable: true,
        reasons: ["feature.md (minor)"],
        entries: [{ id: "feature.md", type: "minor", summary: "Add keyboard shortcut." }],
        updates: [],
        changelog: "- Add keyboard shortcut.",
      },
    ],
    edits: [
      {
        name: "@demo/playground",
        updates: [
          {
            name: "@demo/extension",
            version: "1.1.0",
            section: "devDependencies",
            from: "^1.0.0",
            to: "^1.1.0",
          },
        ],
      },
    ],
    consumed: ["breaking.md", "feature.md"],
  });

  expect(body).toContain("### Group `core` (fixed · alpha)");
  expect(body).toContain("### Ungrouped");
  expect(body).toContain("`@demo/react` *(not published)*");
  expect(body).toContain("fixed group `core`, dependency `@demo/core`");
  expect(body).toContain("#### `@demo/core` `3.0.0-alpha.0`");
  expect(body).toContain("#### `@demo/extension` `1.1.0`");
  expect(body).toContain("<summary>Dependency manifest updates (1)</summary>");
  expect(body).toContain(
    "| `@demo/playground` | `@demo/extension` | `devDependencies` | `^1.0.0` → `^1.1.0` |",
  );
});

test("formats prerelease transitions and collapses large monorepo changelogs", () => {
  const releases: ReleasePrContext["releases"] = [
    {
      name: "pkg-switch",
      oldVersion: "2.0.0-alpha.1",
      newVersion: "2.0.0-beta.0",
      channel: "beta",
      publishable: true,
      reasons: ["Switch to beta"],
      entries: [],
      updates: [],
      changelog: "- Switch to beta.",
    },
    {
      name: "pkg-final",
      oldVersion: "2.0.0-beta.0",
      newVersion: "2.0.0",
      channel: null,
      publishable: true,
      reasons: ["Finalize prerelease"],
      entries: [],
      updates: [],
      changelog: "- Finalize prerelease.",
    },
    ...Array.from({ length: 10 }, (_, i) => ({
      name: "pkg-" + i,
      oldVersion: "1.0.0",
      newVersion: "1.0.1",
      channel: null,
      publishable: true,
      reasons: ["fix.md (patch)"],
      entries: [{ id: "fix.md", type: "patch" as const, summary: "Fix #" + i }],
      updates: [],
      changelog: "- Fix #" + i,
    })),
  ];

  const body = formatReleasePr({
    schemaVersion: 1,
    date: "2026-12-13",
    monorepo: true,
    base: "main",
    branch: "deltra/release",
    releases,
    edits: [],
    consumed: ["fix.md"],
  });

  expect(body).toContain("`switch (beta)`");
  expect(body).toContain("switch to `beta`");
  expect(body).toContain("`finalize`");
  expect(body).toContain("finalize prerelease");
  expect(body).toContain("<summary><code>pkg-0</code> <code>1.0.1</code></summary>");
});

test("formats metadata-only release PRs without version bumps", () => {
  const body = formatReleasePr({
    schemaVersion: 1,
    date: "2026-12-13",
    monorepo: false,
    base: "main",
    branch: "deltra/release",
    releases: [],
    edits: [],
    consumed: ["waiver.md"],
  });

  expect(body).toContain("pending release metadata updates");
  expect(body).not.toContain("## Releases");
  expect(body).not.toContain("## Changelog");
  expect(body).toContain("<summary>Consumed deltrafiles (1)</summary>");
  expect(body).toContain("- `waiver.md`");
});

async function runReleasePr(root: string, api: string, ...args: string[]) {
  const proc = Bun.spawn(
    [
      process.execPath,
      "run",
      "--bun",
      fileURLToPath(new URL("../src/cli/index.ts", import.meta.url)),
      "release-pr",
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
  const out = JSON.parse(await new Response(proc.stdout).text());
  const code = await proc.exited;
  return { code, out };
}

function initRemoteRepo(root: string) {
  const remote = project().root + "/remote.git";
  git(root, "init", "--bare", remote);
  git(root, "init", "-b", "main");
  git(root, "config", "user.name", "Test");
  git(root, "config", "user.email", "test@example.com");
  git(root, "config", "commit.gpgsign", "false");
  git(root, "remote", "add", "origin", remote);
  git(root, "add", ".");
  git(root, "commit", "-qm", "Init");
  git(root, "push", "origin", "main");
}

test("release-pr supports custom formatReleasePr, formatPackage, empty notes and rejects empty bodies", async () => {
  let prBody = "";
  let requests = 0;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    res.writeHead(200, { "Content-Type": "application/json" });
    if (req.method === "GET") {
      res.end(JSON.stringify([]));
      return;
    }
    requests++;
    prBody = JSON.parse(raw).body;
    res.end(JSON.stringify({ html_url: "local-pr" }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  try {
    const api = "http://127.0.0.1:" + (server.address() as AddressInfo).port;

    // 1. Custom formatPackage alone flows into the built-in release PR body.
    const pkgOnly = project({
      "package.json": { name: "pkg-formatter-demo", version: "1.0.0" },
      "deltra.yaml": "formatter: ./pkg-formatter.mjs\ngroups:\n  default:\n    packages: ['**']\n",
      ".deltra/feat.md": "---\npkg-formatter-demo: minor\n---\nAdd widget.\n",
      "pkg-formatter.mjs": `export default {
        formatPackage(ctx) {
          return "* CUSTOM: " + ctx.release.newVersion;
        },
      };`,
    });
    initRemoteRepo(pkgOnly.root);
    const pkgRes = await runReleasePr(pkgOnly.root, api, "--allow-formatter");
    expect(pkgRes.code).toBe(0);
    expect(prBody).toContain("## Releases");
    expect(prBody).toContain("* CUSTOM: 1.1.0");

    // 2. Custom formatPackage + formatReleasePr combined, with dry-run & trust checks.
    const combined = project({
      "package.json": { name: "custom-pr-pkg", version: "1.0.0" },
      "deltra.yaml": "formatter: ./pr-formatter.mjs\ngroups:\n  default:\n    packages: ['**']\n",
      ".deltra/feat.md": "---\ncustom-pr-pkg: minor\n---\nAdd custom PR support.\n",
      "pr-formatter.mjs": `export default {
        formatPackage(ctx) {
          return "PKG(" + ctx.release.newVersion + ")";
        },
        formatReleasePr(ctx) {
          return "# Custom PR (" + ctx.base + ")\\n\\n" + ctx.releases.map((r) => r.name + ": " + r.changelog).join("\\n");
        },
      };`,
    });
    initRemoteRepo(combined.root);

    const dry = cli(combined.root, "release-pr", "--dry-run", "--allow-formatter", "--json");
    expect(dry.status).toBe(0);
    const dryData = JSON.parse(dry.stdout);
    expect(dryData.body).toContain("## Releases");
    expect(dryData.body).toContain("## Changelog");
    expect(dryData.body).not.toContain("# Custom PR");

    const blocked = cli(combined.root, "release-pr", "--json");
    expect(blocked.status).toBe(1);

    const combinedRes = await runReleasePr(combined.root, api, "--allow-formatter");
    expect(combinedRes.code).toBe(0);
    expect(combinedRes.out.url).toBe("local-pr");
    expect(prBody).toBe("# Custom PR (main)\n\ncustom-pr-pkg: PKG(1.1.0)");

    // 3. Empty deltrafile still enforces --allow-formatter and runs formatReleasePr.
    const emptyNote = project({
      "package.json": { name: "empty-note-pkg", version: "1.0.0" },
      "deltra.yaml":
        "formatter: ./empty-formatter.mjs\ngroups:\n  default:\n    packages: ['**']\n",
      ".deltra/waiver.md": "---\n---\n",
      "empty-formatter.mjs": `export default {
        formatReleasePr(ctx) {
          return "Waiver PR: " + ctx.consumed.join(", ");
        },
      };`,
    });
    initRemoteRepo(emptyNote.root);
    expect(cli(emptyNote.root, "release-pr", "--json").status).toBe(1);
    const emptyRes = await runReleasePr(emptyNote.root, api, "--allow-formatter");
    expect(emptyRes.code).toBe(0);
    expect(prBody).toBe("Waiver PR: waiver.md");

    // 4. Empty return value from formatReleasePr fails before creating a PR.
    const badFormatter = project({
      "package.json": { name: "bad-formatter-pkg", version: "1.0.0" },
      "deltra.yaml": "formatter: ./bad-formatter.mjs\ngroups:\n  default:\n    packages: ['**']\n",
      ".deltra/fix.md": "---\nbad-formatter-pkg: patch\n---\nFix.\n",
      "bad-formatter.mjs": `export default {
        formatReleasePr() {
          return "   ";
        },
      };`,
    });
    initRemoteRepo(badFormatter.root);
    const beforeRequests = requests;
    const badRes = await runReleasePr(badFormatter.root, api, "--allow-formatter");
    expect(badRes.code).toBe(1);
    expect(badRes.out.error).toContain("Expected Markdown from formatReleasePr");
    expect(requests).toBe(beforeRequests);

    // 5. Oversized custom formatReleasePr output is truncated cleanly with a warning.
    const hugeFormatter = project({
      "package.json": { name: "huge-formatter-pkg", version: "1.0.0" },
      "deltra.yaml": "formatter: ./huge-formatter.mjs\ngroups:\n  default:\n    packages: ['**']\n",
      ".deltra/fix.md": "---\nhuge-formatter-pkg: patch\n---\nFix.\n",
      "huge-formatter.mjs": `export default {
        formatReleasePr() {
          return Array.from({ length: 2000 }, (_, i) => "- Line " + i + " " + "x".repeat(40)).join("\\n");
        },
      };`,
    });
    initRemoteRepo(hugeFormatter.root);
    const hugeRes = await runReleasePr(hugeFormatter.root, api, "--allow-formatter");
    expect(hugeRes.code).toBe(0);
    expect(prBody.length).toBeLessThanOrEqual(maxPrBodyLength);
    expect(prBody).toContain("Truncated to fit GitHub's pull request body size limit");
    expect(hugeRes.out.warnings).toContain(
      "Truncated the custom release PR body to fit GitHub's size limit.",
    );
  } finally {
    server.close();
  }
});

test("degrades PR body cleanly in stages when exceeding the size limit", () => {
  const releases: ReleasePrContext["releases"] = Array.from({ length: 12 }, (_, i) => ({
    name: "@demo/pkg-" + i,
    oldVersion: "1.0.0",
    newVersion: "1.1.0",
    channel: null,
    publishable: true,
    reasons: ["feature-" + i + ".md (minor)"],
    entries: [{ id: "feature-" + i + ".md", type: "minor", summary: "Feature " + i }],
    updates: [],
    changelog: "- Feature " + i + ": " + "details ".repeat(30),
  }));
  const ctx: ReleasePrContext = {
    schemaVersion: 1,
    date: "2026-12-13",
    monorepo: true,
    base: "main",
    branch: "deltra/release",
    releases,
    edits: Array.from({ length: 8 }, (_, i) => ({
      name: "@demo/app-" + i,
      updates: [
        {
          name: "@demo/pkg-0",
          version: "1.1.0",
          section: "devDependencies",
          from: "^1.0.0",
          to: "^1.1.0",
        },
      ],
    })),
    consumed: Array.from({ length: 20 }, (_, i) => "feature-" + i + ".md"),
  };

  // Stage 2a: secondary lists compact to one-liners while changelogs remain intact.
  const full = formatReleasePr(ctx, 100000);
  const stage2a = formatReleasePr(ctx, full.length - 50);
  expect(stage2a.length).toBeLessThanOrEqual(full.length - 50);
  expect(stage2a).toContain("## Releases");
  expect(stage2a).toContain("Feature 0:");
  expect(stage2a).toContain("Consumed deltrafiles: 20 files.");
  expect(stage2a).toContain("Dependency manifest updates: 8 updates.");

  // Stage 2b: full Releases table stays, changelogs point to CHANGELOG.md diffs.
  const stage2b = formatReleasePr(ctx, 2000);
  expect(stage2b.length).toBeLessThanOrEqual(2000);
  expect(stage2b).toContain("| `@demo/pkg-11` |");
  expect(stage2b).toContain("Review the generated `CHANGELOG.md` files in the Files changed tab.");

  // Stage 3: Releases table truncates cleanly at a row boundary.
  const stage3 = formatReleasePr(ctx, 800);
  expect(stage3.length).toBeLessThanOrEqual(800);
  expect(stage3).toContain("| `@demo/pkg-0` |");
  expect(stage3).toContain(
    "more packages. Review the Files changed tab for the full release diff.",
  );

  // Helper preserves line boundaries.
  const trimmed = truncatePrBody("line 1\nline 2\nline 3\n" + "a".repeat(200), 160);
  expect(trimmed.length).toBeLessThanOrEqual(160);
  expect(trimmed).toContain("Truncated to fit GitHub's pull request body size limit");
});
