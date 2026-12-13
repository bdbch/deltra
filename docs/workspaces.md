# Workspaces

Deltra reads `workspaces` in `package.json` or `packages` in `pnpm-workspace.yaml`. It uses `packageManager` when set, then pnpm workspace metadata or a lockfile, and falls back to npm. Install that package manager before running `version` or `publish`.

An empty `deltra.yaml` gives each package its own stable version. Add groups only where packages share a release policy.

```yaml
includeRoot: false
ignore: ["@acme/example-*"]
groups:
  editor:
    packages: ["@acme/core", "@acme/web"]
    versioning: fixed
  plugins:
    packages: ["@acme/plugin-*"]
    versioning: linked
    prerelease: beta
```

Patterns match package names. In a group, use `["@acme/*", "!@acme/preview"]` to leave one package out. It can still release independently. An unknown exact name or overlapping groups fail validation. An unmatched glob generates a warning. Ungrouped packages use the project defaults.

In a monorepo, Deltra includes a named, non-private root by default. Private members can receive versions but never publish. Use `ignore` to exclude a package entirely. Managed packages cannot use `workspace:` to depend on excluded packages.

## Choose a versioning policy

Suppose `core` is at `1.0.0` and `web` at `1.4.0`. Only `core` requests a patch, and neither depends on the other.

| `versioning`            | Next core | Next web  |
| ----------------------- | --------- | --------- |
| `independent` (default) | 1.0.1     | unchanged |
| `linked`                | 1.4.1     | unchanged |
| `fixed`                 | 1.4.1     | 1.4.1     |

Deltra takes the strongest requested bump once per release target. Linked and fixed groups start from the highest member version.

## Internal dependencies

By default, `dependencyUpdates: out-of-range` keeps compatible ranges. If `web` depends on `core` at `^1.0.0`, releasing `core@2.0.0` changes the range to `^2.0.0` and requests a patch for `web`.

- Runtime and optional dependencies request a patch.
- An incompatible peer update across a major version requests a major. Other incompatible peer updates request a patch.
- Development dependencies can change a manifest without releasing the dependent.

Set `dependencyUpdates: always` to release dependents even when a runtime, optional or peer range still fits. Compatible ranges stay intact. Deltra treats `workspace:*` as an exact pin and preserves `workspace:^` and `workspace:~` shorthand. Review complex ranges in `status`. An incompatible union can become a single range.

## Catalogs

For an internal dependency declared as `catalog:` or `catalog:ui`, Deltra reads the shared range from `pnpm-workspace.yaml`, Yarn's `.yarnrc.yml` or Bun's `package.json`. A range update changes the shared entry. The manifest keeps its reference. Review every consumer of that entry, including packages outside the release group.

See [prereleases](prereleases.md) for running different channels in one workspace.
