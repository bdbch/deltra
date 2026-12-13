## Approach

Dependency-ordered implementation, not calendar estimates. Build one durable release core and layer capabilities on top. Phases are proposed; no deadlines or owners assigned.

## Phase 0 — Compatibility and contracts

- [x] Inspect Bumpy and Changesets formats and release planners.
- [x] Record [reference cases](../tests/compatibility/) for versioning, prereleases and dependency updates.
- [x] Decide how to handle dependency types, cycles, mixed channels, empty deltrafiles and root changelogs.
- [x] Choose the command, config and package names and check the public npm registry.

The [decisions](decisions.md) define Deltra's behavior where the reference tools differ.

## Phase 1 — Foundation

- [ ]  TypeScript project with Bun, Node-compatible CLI skeleton, diagnostics, JSON output and test harness.
- [ ]  YAML config/schema, workspace discovery for npm/pnpm/Yarn/Bun.
- [ ]  Group glob resolution, ignores, private/root policy.
- [ ]  Deltrafile parser and validation.

Exit: init/check work on single and multi-package fixtures; overlapping groups fail clearly.

## Phase 2 — Release engine

- [ ]  Independent, fixed and linked planning.
- [ ]  Internal dependency propagation and npm-compatible range handling.
- [ ]  Group/global prerelease state and transitions.
- [ ]  Deterministic reason graph, status and JSON preview.

Exit: golden fixtures pass; mixed alpha/stable/beta scenario and no-intent stable exit work.

## Phase 3 — Local workflow

- [ ]  Interactive/noninteractive add, Git diff preselection, empty intents.
- [ ]  Built-in TypeScript root/package changelog formatters.
- [ ]  Version executor, lockfile updates and intent/state lifecycle.
- [ ]  Dry-run coverage and recovery tests.

Exit: complete local release workflow; dry runs leave project unchanged; repeat version is a no-op.

## Phase 4 — Registry publishing

- [ ]  Registry resolution and native package-manager publishing.
- [ ]  Dist-tags, private exclusions, dependency ordering and bounded parallelism.
- [ ]  Retry and failure reconciliation; auth/OIDC integration tests.

Exit: partial failures recover safely; no duplicate versions or accidental stable tags.

## Phase 5 — Git automation

- [ ]  Provider interface and GitHub adapter.
- [ ]  Idempotent release PR creation/update and direct release support.
- [ ]  Package tags and none/package/group/project platform releases.
- [ ]  Optional thin GitHub Action.

Exit: feature PR → release PR → publish → tags/releases works in sandbox; reruns reconcile.

## Phase 6 — Extensibility and migration

- [ ]  JS/TS formatter API, external module loading in both distributions, documented trust/isolation policy.
- [ ]  Automatic Changesets/Bumpy migration with dry run and explicit unsupported-field reporting.
- [ ]  Native reading of foreign deltrafile formats as follow-up compatibility work.

Exit: custom formatter works; migration preserves versions and changelogs; no destructive defaults.

## Phase 7 — Distribution and release readiness

- [ ]  Publish Node.js-compatible JavaScript npm package first; add standalone Bun-compiled executables for supported x64/ARM64 targets via GitHub Releases.
- [ ]  Installation smoke tests for npm/pnpm/Yarn/Bun and standalone executables; verify identical release plans across runtimes.
- [ ]  Documentation, examples, schema, CI recipes and migration guide.
- [ ]  Performance benchmarks, security review, error/recovery documentation.

Exit: public release candidate meets all agreed product requirements; unsupported behavior is documented.

## Later

Additional ecosystem adapters (PHP, Rust), GitLab cloud/self-hosted, Forgejo/Codeberg, Tangled and other providers. Consider additional distribution channels only when useful.

## Release gates

Core correctness before automation; dry-run guarantees before mutation commands ship; registry retry correctness before public publishing; reference compatibility before migration claims. Track unresolved specification decisions as blockers, not as silently accepted behavior.
