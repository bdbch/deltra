## Design

TypeScript-first architecture with Bun for development, package management, bundling and executable compilation. Use Node.js-compatible APIs throughout the core. Keep the release engine pure and ecosystem-neutral; isolate filesystem, Git, registry and runtime effects. Start with one package and clear modules; split packages only where justified.

## Modules

| Module | Responsibility |
| --- | --- |
| cli | Commands, interactive prompts, flags, output, exit codes |
| config | YAML parsing, schema, inheritance and validation |
| core | Domain types, version planning, group and prerelease resolution |
| ecosystem | Internal adapter contracts |
| javascript | Manifest discovery, npm ranges, workspace protocols, lockfile/publish integration |
| git | Local refs, diffs, tags and worktree operations |
| providers | GitHub implementation behind provider interface |
| changelog | Built-in TypeScript renderers and JS/TS formatter loading |
| execution | Apply plans, transactional file staging, publish scheduling |
| migration | Source detection and format conversion |

## Data model

ProjectSnapshot: packages, resolved groups, config, pending intents, prerelease state, Git base. Package: identity, path, version, visibility, dependencies, ecosystem metadata. Group: membership, versioning, channel and overrides. Deltrafile: ID, package bump map, summary. ReleasePlan (internal, not a deltrafile): package changes, reasons, manifest edits, changelog inputs, state transitions and consumed IDs. PublishPlan: registry targets, dist-tags, dependency order and observed registry status.

## Planner

1. Read and validate snapshot.
2. Aggregate deltrafile intents and lifecycle transitions.
3. Compute candidate versions and group alignment.
4. Propagate dependency updates to a fixed point with convergence checks.
5. Produce immutable plan and reason graph.
6. Render preview or apply through an executor.

Use deterministic ordering, explicit date input and no network or filesystem writes inside core. Status, version and release-pr share the planner. Publishing independently reconciles local versions with registry state.

## Adapter boundaries

Ecosystem adapter: discover packages, parse dependency constraints, calculate manifest edits, resolve publish metadata, update lockfiles and publish through native tooling. JS first; PHP/Composer and Cargo later. Keep npm-specific range syntax outside generic core.
Provider adapter: identify remote, find/create/update release PR, create/reconcile platform releases, support configurable host and auth. GitHub first; GitLab, Forgejo/Codeberg and Tangled later. Local Git operations remain separate. No public dynamic adapter loading initially.

## Formatter API

Proposed npm package @deltra/plugin-api exports defineFormatter with formatRoot(context) and formatPackage(context). Context includes schema version, date, packages, old/new versions, entries and reasons. Return Markdown fragment; Deltra owns file placement. Built-ins in TypeScript. Load custom JS/TS formatters through a versioned TypeScript API; no Rust/Node bridge. External module resolution and TS loading under Node.js and compiled Bun executables, plugin trust and enforceable dry-run isolation remain open; do not execute arbitrary untrusted code during a guaranteed nonmutating preview.

## Persistence and execution

deltra.yaml is desired config. .deltra/*.md are intents. .deltra/state.json is machine-managed lifecycle state only when required. Registry is publishing source of truth; no persistent publish manifest. Stage and validate all local edits before applying; use atomic file replacements where possible, detect stale snapshots and provide recovery on lockfile failures. Cross-file atomicity is not guaranteed by filesystem rename alone; design rollback or journal strategy before release.

## Publishing

Delegate package-manager-specific operations to native tools; avoid reimplementing auth or lockfiles. Build dependency DAG, handle cycles explicitly, bounded concurrency, classify missing vs auth/network failures. Never treat a failed lookup as proof of absence. Reconcile tags/releases after successful publish and on retries. Redact secrets from logs and JSON.

## CLI and diagnostics

Human output and versioned JSON derive from the same structured result. TTY detection, no-color, verbose and noninteractive modes. Dry-run routes through read-only planning; no shell hooks. Git diff uses explicit base and handles renames/deletions.

## Testing

Unit tests for versioning and ranges; property tests for deterministic convergence; golden compatibility fixtures; temp workspace integration tests for all package managers; mocked registries and providers; end-to-end GitHub sandbox tests; cross-platform binary smoke tests. Verify dry-run filesystem hashes and zero remote mutations.

## Proposed tooling

Consider citty, @clack/prompts, Zod, yaml, semver, tinyglobby, execa and Octokit. Bun Test, tsc, Oxlint and Oxfmt for development; validate dependencies under both Node.js and Bun. Use native Git executable initially if it simplifies correctness. No dependency choices are final.

## Open technical risks

Prerelease state migration, mixed-channel dependency ranges, linked alignment, cycles, lockfile reproducibility, formatter isolation, aggregate release identity and npm package naming and standalone runtime compatibility.
