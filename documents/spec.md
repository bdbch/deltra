## Status

Use SemVer. The [release decisions](decisions.md) define how Deltra handles cases where the reference tools differ.

## Configuration

```yaml
prerelease: null
includeRoot: false
dependencyUpdates: out-of-range
groups:
  core:
    packages: ["@demo/core", "@demo/react", "@demo/vue"]
    versioning: fixed
    prerelease: alpha
  extensions:
    packages: ["@demo/extension-*"]
    versioning: independent
  react-ui:
    packages: ["@demo/react-ui-*"]
    versioning: fixed
    prerelease: beta
    publish:
      tag: next
ignore: ["@demo/playground"]
releases:
  strategy: group
```

Accept mandatory nonempty `groups` and reject empty YAML. In a monorepo, include a public root and exclude a private root unless `includeRoot` overrides the default. Every managed package must belong to exactly one group; ignored packages are exempt. Group settings override global settings. An omitted `prerelease` inherits the global value. Explicit `null` selects stable releases. Reject unknown keys, invalid types, unknown package names, groups without a positive pattern, ungrouped packages and overlapping groups. Group `packages` patterns support `!` exclusions. Warn when a glob matches no packages.

## Discovery and deltrafiles

Discover workspace manifests and package manager; reject duplicate names. Private packages remain versionable except ignored root by default. Ignored packages are not released; detect unsafe dependencies on them.

```markdown
---
"@demo/core": major
"@demo/react": patch
---

Add custom editor events.
```

Store individual files in `.deltra/*.md`. Validate package names and bump values. Require a description for nonempty releases. Apply the highest bump per package. Consume files only after successful versioning. Retain prerelease entries until finalization and track processed IDs in `.deltra/state.json` to avoid applying them twice. See [empty deltrafiles and coverage](decisions.md#deltrafiles-and-coverage).

## Versioning

Independent packages use their own highest requested bump. Fixed groups release all members together. [Linked groups](decisions.md#linked-groups-share-a-target-version) release only affected members. Both group strategies apply the highest requested bump to the highest version in the group.
Resolve groups and dependencies iteratively until no further bumps are required. Record all reasons, including direct intent, group alignment, dependency update and prerelease transition. Stable examples: 2.5.0 + patch = 2.5.1; minor = 2.6.0; major = 3.0.0. Respect SemVer 0.x behavior; do not silently invent breaking-change policies.

## Prereleases

Desired channel in YAML; persisted .deltra/state.json if needed for baseline, target and consumed intents. Each independent package or coordinated group has its own lifecycle.

| Event | Example |
| --- | --- |
| Enter alpha with major intent | 2.5.0 → 3.0.0-alpha.0 |
| New fix | 3.0.0-alpha.1 |
| Switch channel | 3.0.0-beta.0 |
| Exit | 3.0.0 |
| Exit with no new deltrafile | 3.0.0-alpha.53 → 3.0.0 |

A run without changes leaves counters unchanged. Track the stable baseline, target and last counter per target and channel. A new channel starts at zero. Returning to a previous channel continues its counter for that target. Recalculate the target only when a stronger request raises it above the current target. On exit, include new requests before finalizing. Reject invalid SemVer identifiers. Require a tag override if the channel is not a valid npm tag.

## Dependencies

Default `out-of-range`: core 2.0.0 to 2.1.0 requires no bump for a dependent on `^2.0.0`. Version 3.0.0 requires a range update and a patch for that dependent. `always` also propagates patches through compatible runtime dependencies. Preserve stronger explicit bumps. Use npm semver for ranges, including `workspace:^`, `workspace:~` and explicit workspace ranges. Follow the [dependency rules](decisions.md#internal-dependency-updates), [channel rules](decisions.md#dependency-updates-preserve-release-channels) and [cycle policy](decisions.md#dependency-cycles).

## Changelogs

Use the [root changelog rules](decisions.md#root-changelog) with an explicit UTC date. Group workspace package changelogs by version. Include relevant deltrafile descriptions and dependency updates. Custom JS/TS formatters receive structured context and return Markdown. Validate isolation and loading in both distributions before enabling external formatters.

## Commands

| Command | Contract |
| --- | --- |
| init | Discover project and create minimal config with a default group |
| add | Interactive Git-based package preselection, searchable list, group selection, bump and summary; noninteractive equivalents; --empty |
| status | Read-only full release preview with reasons |
| check | Validate config/files; --since origin/main checks changed package coverage |
| version | Apply computed manifest, lockfile, changelog and state changes; consume intents |
| publish | Query configured registries and publish missing public versions |
| release-pr | Create/update a release branch and PR using same planner |
| migrate | Detect Changesets/Bumpy, preview conversion, preserve history |

All mutating commands support `--dry-run`. Dry runs must leave files, refs, registries and PRs unchanged. Use `--json` for a single JSON result on stdout with `schemaVersion: 1`. Send human diagnostics to stderr. Return a nonzero exit code on failure. Never prompt in CI.

## Publishing and Git

Respect registry routing, npmrc, publishConfig and package-manager authentication. Publish dependencies first; parallelize independent nodes; skip already published versions; block dependents on failed dependencies. Retry missing versions without rollback. Stable tag latest, prerelease tag from channel, group/global override. Dist-tag recovery and cycle behavior require tests.
Default tags vVERSION for single package and PACKAGE@VERSION for monorepos, configurable. Platform release modes none/package/group/project; default group. Explicit project mode aggregates all published packages into one project release.

## Migration and validation

Detect the source tool automatically. On ambiguity, prompt or require explicit noninteractive selection. Preserve existing versions and changelogs. Report unsupported settings and state. Keep migration non-destructive by default.

## Acceptance fixtures

- Mixed fixed alpha, independent stable and fixed beta groups release together.
- Group glob collision fails before mutation.
- Alpha exit with no intents produces stable target.
- Multiple intents aggregate to highest bump.
- Transitive out-of-range dependency updates converge.
- Private packages version but never publish.
- Partial publishing retry skips existing versions.
- Every dry run leaves filesystem and remote state unchanged.
- Single package produces exactly one changelog.

## Compatibility gate

Build golden fixtures from actual Bumpy and Changesets versions before claiming parity. Unresolved policies above are not final decisions.
