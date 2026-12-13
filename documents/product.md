## Vision

Delt is a fast, predictable release management CLI for JavaScript and TypeScript projects, built in TypeScript with Bun tooling. Inspired primarily by Bumpy and Changesets, with first-class support for complex monorepos.

## Principles

- Independent by default; groups are optional release domains.
- Granular prereleases: stable, alpha, beta and custom channels can coexist.
- Zero config first; explicit overrides for complex projects.
- Explain every version change and preview every mutation.
- Pragmatic performance, platform independence, easy migration.

## Scope and agreed requirements

- Discover single packages and npm, pnpm, Yarn and Bun workspaces automatically. Manage private workspace packages without publishing them; support explicit ignores. Private monorepo roots excluded by default, public roots included; includeRoot override.
- YAML configuration with JSON Schema. Flat, mutually exclusive groups selected by package names or globs; overlap is an error. Independent, fixed and linked versioning.
- Global prerelease default with group overrides; explicit null means stable. Removing prerelease mode finalizes the current target version without requiring a deltfile.
- Deltfiles: individual Markdown files with YAML frontmatter, package-to-bump mapping and description. Empty files explicitly signal no release needed. Future native Changesets/Bumpy format support and automatic migration.
- Internal dependency propagation defaults to out-of-range; always is configurable globally and per group. Transitive updates and workspace protocols.
- Root changelog grouped by date for monorepos; single-package and per-package changelogs grouped by version, without redundant package headings. Two built-in TypeScript formatters plus custom JS/TS formatter API.
- CLI: init, add, status, check, version, publish, release-pr, migrate. Interactive search and Git-based preselection, group selection, noninteractive flags, JSON output, dry runs and explanations.
- Release PR and direct release workflows. GitHub first; provider adapters later for GitLab (managed/self-hosted), Forgejo/Codeberg, Tangled and others.
- Publish all missing public local versions to npm-compatible registries; respect npmrc, publishConfig, credentials and trusted publishing. Derive dist-tag from prerelease channel, stable defaults to latest; overrides allowed. Retry safely without unpublishing.
- Package-level Git tags; platform release modes none, package, group, project. Default group, falling back to project if no groups exist.
- Two distributions from one TypeScript codebase: a Node.js-compatible npm package for npx and package-manager installation, and standalone executables compiled with Bun for supported Windows, macOS and Linux targets. Either distribution can be used by any ecosystem.

## Non-goals

No build orchestration or custom lifecycle hooks. No initial PHP/Rust publishing support, but ecosystem-neutral core. No public ecosystem/provider plugin API initially. No proprietary credential store.

## Success criteria

A new project can initialize and release without custom configuration. A monorepo can release a fixed alpha core, independent stable extensions and fixed beta UI in one run. Every automatic bump is explainable; dry runs never mutate project or remote state. A partial registry failure can be retried.

## Open decisions

Exact Bumpy/Changesets parity, prerelease edge cases, linked semantics, root changelog collision, formatter runtime/isolation, release-tag recovery and distribution package names require validation. See SPEC and ARCHITECTURE.
