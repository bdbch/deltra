# Workspaces and prereleases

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

Patterns match package names. An unknown exact name or overlapping groups fail validation. An unmatched glob generates a warning. Ungrouped packages use the project defaults.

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

## Run a beta

Set `prerelease: beta` on a group or at the top level. Add a minor note for a package at `1.2.3` and run `version`. Commit `.deltra/state.json` with the manifests. It records the target version, counters and notes needed for the stable changelog.

| Next action                | Version after `deltra version` |
| -------------------------- | ------------------------------ |
| Apply the minor note       | `1.3.0-beta.0`                 |
| Add a patch note           | `1.3.0-beta.1`                 |
| Switch to `prerelease: rc` | `1.3.0-rc.0`                   |
| Set `prerelease: null`     | `1.3.0`                        |

A new channel starts at zero. Returning to a previous channel for the same target resumes its counter. Switching channels and finalizing need no new note. A group can override a global channel with `null` to stay stable.

If a merge restores a note already listed in prerelease state, remove the duplicate. For a different change, use a new filename.

If Deltra reports stale state, restore the matching manifests and state from the same commit before retrying.

## Editor support

Run `deltra check --schema > deltra.schema.json`. Add `# yaml-language-server: $schema=./deltra.schema.json` to the top of `deltra.yaml`.
