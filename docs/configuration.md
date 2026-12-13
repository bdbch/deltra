# Configure Deltra

Start with an empty `deltra.yaml` in the workspace root. Add only settings you need.

```yaml
changedFilePatterns: ["src/**", "package.json", "!**/*.test.ts"]
publish:
  exclude: ["@acme/playground"]
releasePr:
  mode: per-target
releases:
  strategy: group
  groupTag: "{group}@{version}"
  makeLatest: false
groups:
  core:
    packages: ["@acme/core"]
    versioning: fixed
    releases:
      tag: "v{version}"
      makeLatest: true
  editor:
    packages: ["@acme/web"]
    versioning: fixed
    prerelease: beta
    publish:
      tag: next
```

- `changedFilePatterns` filters paths relative to each package for `check --since` and `add --since`. Exclusions beginning with `!` win. All files count by default.
- `ignore` removes matching package names from release management. `publish.exclude` keeps versioning enabled and skips registry uploads, tags and GitHub Releases. A publishing package cannot depend on an excluded version-only package at runtime.
- `includeRoot` overrides automatic selection of the workspace root.
- `groups` select packages by name. Each package can belong to one group. See [versioning policies](workspaces.md).
- `prerelease`, `dependencyUpdates` and `publish.tag` can be set globally or per group. Group values override project values. Set `prerelease: null` to stay stable.
- `releasePr.mode` chooses between `single` (the default: one release PR for the whole repository) and `per-target` (one branch and release PR per affected group or standalone package).
- Set `publish.tool: npm` at the project level to upload with npm while keeping your workspace manager for versioning. By default, Deltra uses the workspace manager for uploads.
- `formatter` selects a [changelog formatter](changelogs.md). `releases` (and per-group `groups.<name>.releases`) controls [GitHub Releases](publishing.md), including `groupTag`, per-group `tag`, and `makeLatest`.

## Editor support

Run `deltra check --schema > deltra.schema.json`. Add `# yaml-language-server: $schema=./deltra.schema.json` to the top of `deltra.yaml`.
