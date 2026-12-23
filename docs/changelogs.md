# Changelogs

`deltra version` adds a section to each released package's `CHANGELOG.md`. A monorepo also gets one root entry dated in UTC. If the root is itself a package, its release appears in the shared entry.

Write notes for the person upgrading. For a breaking change, show the replacement.

```md
---
"@acme/editor": major
---

Replace `getText()` with `toText()`. The new method preserves line breaks.
```

## Customize changelogs and release PRs

To list just the released packages at the root, put this in `deltra.yaml`.

```yaml
formatter: ./release-notes.mjs
groups:
  main:
    packages: ["**"]
```

Create `release-notes.mjs` next to it.

```js
export default {
  formatRoot({ releases }) {
    return releases.map((item) => "- " + item.name + "@" + item.newVersion).join("\n");
  },
};
```

Deltra supplies the headings and writes the changelog files. Each method returns a nonempty Markdown string synchronously. Omit a method to keep its default.

- `formatRoot({ schemaVersion, date, releases })` receives all releases for the root `CHANGELOG.md`.
- `formatPackage({ schemaVersion, date, releases, release })` receives the current package. The built-in release PR formatter also uses this output.
- `formatReleasePr({ schemaVersion, date, monorepo, base, branch, target, releases, edits, consumed, partial })` returns the full Markdown body for `deltra release-pr`. `target` (`{ kind, name }`) is set for scoped or per-target PRs, and `partial` lists multi-package deltrafiles that were trimmed rather than deleted. Each item in `releases` also includes `channel`, `publishable`, `group` and its rendered `changelog`.

Each release includes `name`, `oldVersion`, `newVersion`, `entries`, `updates` and `reasons`. A dependency-only release may have no entries. With the npm package installed, import `defineFormatter` from `@deltra/cli/formatter` for type checking. For TypeScript files, use Bun or a Node runtime that supports the syntax you use.

## Run trusted code

Review the formatter and its dependencies first. It runs with your process permissions, including access to the environment and filesystem. Never enable an unreviewed formatter in a job with secrets.

```sh
deltra version --allow-formatter
```

`release-pr` accepts the same flag. Dry runs skip the module. To inspect rendered changelogs, run `version` on a disposable branch. To preview the built-in release PR body, run `release-pr --dry-run --json`. Deltra only runs `formatReleasePr` when applying with `--allow-formatter`.
