# Workspaces

Deltra detects workspaces from `pnpm-workspace.yaml` or `workspaces` in `package.json`. It chooses the package manager from `packageManager`, then pnpm workspace metadata, then the lockfile, falling back to npm.

Define at least one group in `deltra.yaml` and assign every managed package to a group, even in a single-package repository. `deltra init` creates a `default` group with `packages: ["**"]`; split it into groups when packages share a version policy or prerelease channel.

```yaml
includeRoot: false
ignore: ["@acme/example-*"]
groups:
  core:
    packages: ["@acme/*", "!@acme/plugin-*"]
    versioning: fixed
  plugins:
    packages: ["@acme/plugin-*"]
    versioning: linked
    prerelease: beta
```

- Patterns match package names. Prefix a pattern with `!` to exclude packages from a group; for example `["@acme/*", "!@acme/very-special"]`.
- An unknown exact package name, overlapping groups or a managed package that belongs to no non-ignored group fails validation. An unmatched glob prints a warning.
- Every package that is not in `ignore` belongs to one group and uses that group's settings.
- Private packages can receive versions and changelogs, but never publish. Use `ignore` to remove a package from Deltra completely, or `publish.exclude` to keep versioning enabled without publishing. Managed packages cannot use `workspace:` to depend on ignored packages.

## Versioning policies

Suppose `@acme/core` is at `1.0.0` and `@acme/web` is at `1.4.0`. Only `@acme/core` requests a `patch`, and neither depends on the other.

| `versioning`            | Next `@acme/core` | Next `@acme/web` | When to use                                                       |
| ----------------------- | ----------------- | ---------------- | ----------------------------------------------------------------- |
| `independent` (default) | `1.0.1`           | unchanged        | Packages release on their own schedule.                           |
| `linked`                | `1.4.1`           | unchanged        | Packages stay aligned when changed, but untouched packages wait.  |
| `fixed`                 | `1.4.1`           | `1.4.1`          | Every package in the group ships the exact same version together. |

Deltra applies the strongest requested bump once per target. `linked` and `fixed` groups always calculate the next version from the highest current version in the group.

## Internal dependencies

By default (`dependencyUpdates: out-of-range`), Deltra keeps compatible ranges untouched. If `@acme/web` depends on `@acme/core` at `^1.0.0` and `@acme/core` releases `2.0.0`, Deltra updates the range to `^2.0.0` and bumps `@acme/web`.

- **Runtime and optional dependencies:** out-of-range update requests a `patch`.
- **Peer dependencies:** out-of-range major update requests a `major`; other out-of-range peer updates request a `patch`.
- **Dev dependencies:** manifest updates without bumping the dependent package.

Set `dependencyUpdates: always` to bump dependents even when their existing range still matches. Deltra treats `workspace:*` as an exact pin and preserves `workspace:^` and `workspace:~` shorthand.

## Catalogs

For internal dependencies declared as `catalog:` or `catalog:ui`, Deltra reads and updates the shared range in `pnpm-workspace.yaml`, `.yarnrc.yml`, or Bun's `package.json`, keeping the `catalog:` reference in each package manifest.

See [Prereleases and snapshots](prereleases.md) to mix stable and prerelease channels in one workspace.
