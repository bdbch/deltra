# Changelogs

`deltra version` adds a section to each released package's `CHANGELOG.md`. A monorepo also gets one root entry dated in UTC. If the root is itself a package, its release appears in the shared entry.

Write notes for the person upgrading. For a breaking change, show the replacement.

```md
---
"@acme/editor": major
---

Replace `getText()` with `toText()`. The new method preserves line breaks.
```

## Customize the root entry

To list just the released packages at the root, put this in `deltra.yaml`.

```yaml
formatter: ./release-notes.mjs
```

Create `release-notes.mjs` next to it.

```js
export default {
  formatRoot({ releases }) {
    return releases.map((item) => "- " + item.name + "@" + item.newVersion).join("\n");
  },
};
```

Deltra supplies the headings and writes the files. Each method returns a nonempty Markdown string synchronously. Omit a method to keep its default.

- `formatRoot({ schemaVersion, date, releases })` receives all releases.
- `formatPackage({ schemaVersion, date, releases, release })` also receives the current package.

Each release includes `name`, `oldVersion`, `newVersion`, `entries`, `updates` and `reasons`. A dependency-only release may have no entries. With the npm package installed, import `defineFormatter` from `@deltra/cli/formatter` for type checking. For TypeScript files, use Bun or a Node runtime that supports the syntax you use.

## Run trusted code

Review the formatter and its dependencies first. It runs with your process permissions, including access to the environment and filesystem. Never enable an unreviewed formatter in a job with secrets.

```sh
deltra version --allow-formatter
```

`release-pr` accepts the same flag. Dry runs skip the module. To inspect the rendered Markdown, run `version` on a disposable branch.
