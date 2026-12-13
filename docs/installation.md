# Installation

Deltra runs on Node.js 22 or later, on Bun, or as a standalone binary.

## Install in your project

Install `@deltra/cli` as a development dependency at the repository root.

```sh
# pnpm
pnpm add -D @deltra/cli@alpha

# npm
npm install -D @deltra/cli@alpha

# yarn
yarn add -D @deltra/cli@alpha

# bun
bun add -d @deltra/cli@alpha
```

Run commands with your package manager (for example `pnpm deltra status`, `npx --no-install deltra status`, or via `package.json` scripts).

## Standalone binary

Download the archive for your platform from [GitHub Releases](https://github.com/bdbch/deltra/releases), extract `deltra`, and add it to your `PATH`. The standalone binary bundles its runtime and does not require Node.js or Bun.

## Verify

```sh
deltra --version
deltra --help
```

## Agent Skill

Install the [Deltra skill](../skills/deltra/SKILL.md) via [skills.sh](https://skills.sh) so AI coding agents know how to write `.deltra/*.md` files directly, run `deltra check`, and verify releases with `--dry-run`:

```sh
npx skills add bdbch/deltra
```

## Requirements

- **Git** for branch comparisons (`--since`), tags, and `release-pr`.
- **Your project's package manager** for lockfile updates and workspace packing.
- **npm** (`>= 11.5.1` for OIDC trusted publishing) for registry lookups, dist-tag repairs, and uploads when `publish.tool: npm` is set.

Next: [run your first release](README.md). To build Deltra from source, see [CONTRIBUTING.md](../CONTRIBUTING.md).
