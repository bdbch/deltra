## Approach

The [user guide](../docs/README.md) covers the implemented workflow. Checked items have local implementation or test coverage. Public distribution, live credentials and hosted CI still need verification.

## Phase 0 — Compatibility and contracts

- [x] Inspect Bumpy and Changesets formats and release planners.
- [x] Record [reference cases](../tests/compatibility/) for versioning, prereleases and dependency updates.
- [x] Decide how to handle dependency types, cycles, mixed channels, empty deltrafiles and root changelogs.
- [x] Choose the command, config and package names and check the public npm registry.

The [decisions](decisions.md) define Deltra's behavior where the reference tools differ.

## Phase 1 — Foundation

- [x] TypeScript project with Bun, Node-compatible CLI skeleton, diagnostics, JSON output and test harness.
- [x] YAML config/schema, workspace discovery for npm/pnpm/Yarn/Bun.
- [x] Group glob resolution, ignores, private/root policy.
- [x] Deltrafile parser and validation.

Exit: init/check work on single and multi-package fixtures; overlapping groups fail clearly.

## Phase 2 — Release engine

- [x] Independent, fixed and linked planning.
- [x] Internal dependency propagation and npm-compatible range handling.
- [x] Group/global prerelease state and transitions.
- [x] Deterministic reason graph, status and JSON preview.

Exit: golden fixtures pass; mixed alpha/stable/beta scenario and no-intent stable exit work.

## Phase 3 — Local workflow

- [x] Interactive/noninteractive add, Git diff preselection, empty intents.
- [x] Built-in TypeScript root/package changelog formatters.
- [x] Version executor, lockfile updates and intent/state lifecycle.
- [x] Dry-run coverage and recovery tests.

Exit: complete local release workflow; dry runs leave project unchanged; repeat version is a no-op.

## Phase 4 — Registry publishing

- [x] Registry resolution and native package-manager publishing.
- [x] Dist-tags, private exclusions, dependency ordering and bounded parallelism.
- [x] Retry and failure reconciliation against a local npm registry.
- [ ] Verify trusted publishing and OIDC with a live registry.

Exit: partial failures recover safely; no duplicate versions or accidental stable tags.

## Phase 5 — Git automation

- [x] Provider interface and GitHub adapter.
- [x] Idempotent release PR creation/update and direct release support.
- [x] Package tags and none/package/group/project platform releases.
- [x] Optional thin GitHub Action.

Exit: feature PR → release PR → publish → tags/releases works in sandbox; reruns reconcile.

## Phase 6 — Extensibility and migration

- [x] JS/TS formatter API, external module loading in both distributions, documented trust/isolation policy.
- [x] Automatic Changesets/Bumpy migration with dry run and explicit unsupported-field reporting.
- [ ] Native reading of foreign deltrafile formats as follow-up compatibility work.

Exit: custom formatter works; migration preserves versions and changelogs; no destructive defaults.

## Phase 7 — Distribution and release readiness

- [x] Build the JavaScript package and eight standalone targets.
- [x] Install the local tarball with npm, pnpm, Yarn and Bun. Compare release plans with the host executable.
- [ ] Verify hosted CI on Linux, macOS and Windows and exercise release automation on GitHub.
- [ ] Confirm scope access, publish the npm package and attach binaries to a GitHub Release.
- [x] Documentation, examples, schema, CI recipes and migration guide.
- [x] Check dependency propagation on a long chain and document recovery.
- [x] Measure in-memory planning on chains of 100, 1,000 and 5,000 packages with exact dependency pins.
- [x] Review release security and address the local findings on registry transport, GitHub credentials and aggregate tags.
- [ ] Verify production permissions, OIDC configuration and package ownership in the release environment.

Exit: public release candidate meets all agreed product requirements; unsupported behavior is documented.

## Local alpha verification

The first local candidate is `0.1.0-alpha.0`. Deltra generated its version, changelog and prerelease state. The alpha remains unpublished.

- Run `bun test` for regression tests, planner comparisons, example projects and simulated GitHub recovery.
- Run `bun run build` and `bun run build:binary` before `bun run test:distribution`. This installs the tarball with npm, pnpm, Yarn and Bun.
- Run `bun run test:registry` with those four tools on the path. It uploads scoped prereleases to a loopback server and checks the packed dependency and retry behavior.
- Run `bun run benchmark` to measure startup, discovery, planning and file writes without lockfiles.

The local builds cover eight targets. Only macOS arm64 and x64 ran locally. The installed package and formatter ran on Node 22, 24 and 26. The release rehearsal covers alpha, beta, RC and stable in disposable workspaces.

## Before public promotion

1. Run the hosted matrix and verify the release branch permissions in a dedicated repository.
2. Confirm access to the npm scope and configure trusted publishing. Verify the first upload and a retry against the intended registry.
3. Review the packed contents and checksums for the exact release commit. Confirm that GitHub tags point at that commit.
4. Promote to beta only after the external checks pass. Exercise the workflow on a real consumer before a release candidate.

## Later

Snapshot templates, custom publish commands, staged publishing, commit-based note generation and PR comments remain follow-up work.

Additional ecosystem adapters (PHP, Rust), GitLab cloud/self-hosted, Forgejo/Codeberg, Tangled and other providers. Consider additional distribution channels only when useful.

## Release gates

Core correctness before automation; dry-run guarantees before mutation commands ship; registry retry correctness before public publishing; reference compatibility before migration claims. Track unresolved specification decisions as blockers, not as silently accepted behavior.
