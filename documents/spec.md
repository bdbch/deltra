## Status

Product decisions are agreed; detailed algorithms below are proposed implementation contracts pending compatibility tests against Bumpy and Changesets. SemVer is mandatory.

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

Key spellings beyond agreed examples are proposed. Empty YAML is valid. includeRoot omitted uses automatic root policy; false in this example explicitly excludes the monorepo root. Group settings override global settings; missing prerelease inherits, explicit null disables. Reject invalid types, unknown package references and overlapping resolved group membership; unmatched globs should warn (proposed).

## Discovery and deltfiles

Discover workspace manifests and package manager; reject duplicate names. Private packages remain versionable except ignored root by default. Ignored packages are not released; detect unsafe dependencies on them.

```markdown
---
"@demo/core": major
"@demo/react": patch
---

Add custom editor events.
```

Store individual files in .delt/*.md. Empty frontmatter represents intentional no-release. Validate package names and bump values. Aggregate multiple intents by maximum bump, not addition. Consume processed files only after successful version application; prerelease history must remain available until finalization. Exact retention policy pending parity tests.

## Versioning

Independent: apply each package's highest requested bump. Fixed: align all members to a common target and release together. Linked: only affected members release at a shared target; unchanged members stay unchanged. Proposed target calculation uses highest applicable current/base version and highest requested bump; verify exact behavior against reference tools before freezing.
Resolve groups and dependencies iteratively until no further bumps are required. Record all reasons, including direct intent, group alignment, dependency update and prerelease transition. Stable examples: 2.5.0 + patch = 2.5.1; minor = 2.6.0; major = 3.0.0. Respect SemVer 0.x behavior; do not silently invent breaking-change policies.

## Prereleases

Desired channel in YAML; persisted .delt/state.json if needed for baseline, target and consumed intents. Each independent package or coordinated group has its own lifecycle.

| Event | Example |
| --- | --- |
| Enter alpha with major intent | 2.5.0 → 3.0.0-alpha.0 |
| New fix | 3.0.0-alpha.1 |
| Switch channel | 3.0.0-beta.0 |
| Exit | 3.0.0 |
| Exit with no new deltfile | 3.0.0-alpha.53 → 3.0.0 |
| No-op runs must not increment counters. Proposed: retain target unless cumulative intent requires a higher bump from the stable baseline. Verify channel switches, reentry, existing prereleases, new packages, group changes and simultaneous exit plus new intents against reference tools. Channel identifiers must be valid SemVer and valid npm tags or require override. |  |

## Dependencies

Default out-of-range: core 2.0.0 → 2.1.0 with dependent ^2.0.0 requires no bump; 3.0.0 requires range update and dependent patch. Always: propagate a patch on each internal release. Preserve stronger explicit bumps. Support workspace:*, workspace:^, workspace:~ and explicit workspace ranges. Use npm-compatible range semantics via the npm semver library. Open: peer dependency policy, dev/optional dependencies, cycles, prerelease range compatibility and stable packages depending on prerelease packages. Never silently publish an incompatible dependency graph.

## Changelogs

Root monorepo entries grouped by release date, with package/version sections. Package changelogs and single-package root grouped by version. Include relevant deltfile descriptions and dependency updates; avoid duplicate root file writes. Preserve historical content. Proposed: UTC date supplied explicitly to planner; same-day releases merge under one heading. Custom JS/TS formatter receives structured context and returns Markdown; no mutation authority by contract. Isolation and exact API pending. Both Node.js package and Bun-compiled executable must support equivalent formatter behavior; external TypeScript loading requires validation.

## Commands

| Command | Contract |
| --- | --- |
| init | Discover project and create minimal config |
| add | Interactive Git-based package preselection, searchable list, group selection, bump and summary; noninteractive equivalents; --empty |
| status | Read-only full release preview with reasons |
| check | Validate config/files; --since origin/main checks changed package coverage |
| version | Apply computed manifest, lockfile, changelog and state changes; consume intents |
| publish | Query configured registries and publish missing public versions |
| release-pr | Create/update a release branch and PR using same planner |
| migrate | Detect Changesets/Bumpy, preview conversion, preserve history |
| All mutating commands support --dry-run; --json provides machine-readable output, no interactive prompts in CI. Dry runs must not modify files, refs, registries or PRs. Proposed: errors on stderr, nonzero exit on failure, deterministic JSON schema. |  |

## Publishing and Git

Respect registry routing, npmrc, publishConfig and package-manager authentication. Publish dependencies first; parallelize independent nodes; skip already published versions; block dependents on failed dependencies. Retry missing versions without rollback. Stable tag latest, prerelease tag from channel, group/global override. Dist-tag recovery and cycle behavior require tests.
Default tags vVERSION for single package and PACKAGE@VERSION for monorepos, configurable. Platform release modes none/package/group/project; default group with project fallback. Proposed: aggregate ungrouped packages into project release; define stable aggregate tag identity and retry reconciliation before shipping.

## Migration and validation

Auto-detect source tool; prompt on ambiguity or require explicit noninteractive selection. Preserve existing versions/changelogs; report unsupported settings and state. Non-destructive by default. Check changed packages against newly added/modified deltfiles relative to Git base; empty intent can waive release requirement (exact waiver scope pending).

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
