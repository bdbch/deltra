## Vision

Deltra is a fast, predictable release management CLI for JavaScript and TypeScript projects, built in TypeScript with Bun tooling. Inspired primarily by Bumpy and Changesets, with first-class support for complex monorepos.

## Principles

- Independent by default; every package belongs to a product group, even in a single-package repository.
- Granular prereleases: stable, alpha, beta and custom channels can coexist.
- Minimal config first; `init` creates a default group, explicit overrides for complex projects.
- Explain every version change and preview every mutation.
- Pragmatic performance, platform independence, easy migration.

## Scope and agreed requirements

- Discover single packages and npm, pnpm, Yarn and Bun workspaces automatically. Manage private workspace packages without publishing them; support explicit ignores. Private monorepo roots excluded by default, public roots included; includeRoot override.
- YAML configuration with JSON Schema. Required, flat, mutually exclusive groups selected by package names or globs with `!` exclusions; overlap and ungrouped packages are errors. Independent, fixed and linked versioning.
- Global prerelease default with group overrides; explicit null means stable. Removing prerelease mode finalizes the current target version without requiring a deltrafile.
- Deltrafiles: individual Markdown files with YAML frontmatter, package-to-bump mapping and description. Empty files explicitly signal no release needed. Future native Changesets/Bumpy format support and automatic migration.
- Internal dependency propagation defaults to out-of-range; always is configurable globally and per group. Transitive updates and workspace protocols.
- Root changelog grouped by date for monorepos; single-package and per-package changelogs grouped by version, without redundant package headings. Two built-in TypeScript formatters plus custom JS/TS formatter API.
- CLI: init, add, status, check, version, publish, release-pr, migrate. Interactive search and Git-based preselection, group selection, noninteractive flags, JSON output, dry runs and explanations.
- Release PR and direct release workflows. GitHub first; provider adapters later for GitLab (managed/self-hosted), Forgejo/Codeberg, Tangled and others.
- Publish all missing public local versions to npm-compatible registries; respect npmrc, publishConfig, credentials and trusted publishing. Derive dist-tag from prerelease channel, stable defaults to latest; overrides allowed. Retry safely without unpublishing.
- Package-level Git tags; platform release modes none, package, group, project. Default group.
- Two distributions from one TypeScript codebase: a Node.js-compatible npm package for npx and package-manager installation, and standalone executables compiled with Bun for supported Windows, macOS and Linux targets. Either distribution can be used by any ecosystem.

## Non-goals

No build orchestration or custom lifecycle hooks. No initial PHP/Rust publishing support, but ecosystem-neutral core. No public ecosystem/provider plugin API initially. No proprietary credential store.

## Success criteria

A new project can initialize with a default group and release without custom configuration. A monorepo can release a fixed alpha core, independent stable extensions and fixed beta UI in one run. Every automatic bump is explainable; dry runs never mutate project or remote state. A partial registry failure can be retried.

## Open decisions

See the [release decisions](decisions.md) for the agreed behavior. Formatter isolation, release-tag recovery and platform support still need validation before distribution.
