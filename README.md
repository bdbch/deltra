# Deltra

Release management for JavaScript and TypeScript packages and monorepos. Commit a short Markdown note with each change. Deltra calculates versions, updates internal dependencies and lockfiles, writes changelogs, opens release PRs, and publishes to npm.

## Install

Requires Node.js 22+ or Bun.

```sh
pnpm add -D @deltra/cli@alpha
```

Works with npm, pnpm, Yarn, and Bun. See [Installation](docs/installation.md) for other package managers and standalone binaries.

## How it works

1. Initialize Deltra once at your repository root.

```sh
deltra init
```

2. Record a release note with your change and commit the generated file in `.deltra/`.

```sh
deltra add
```

3. Preview and apply versions, dependency updates, and changelogs.

```sh
deltra status
deltra version --dry-run
deltra version
```

4. Publish versions missing from the registry (and optionally push Git tags and GitHub Releases).

```sh
deltra publish --dry-run
deltra publish --github
```

In CI, use `deltra release-pr` instead of `deltra version` to review changes in a pull request before publishing.

## Configure a monorepo

Create `deltra.yaml` in the workspace root. Every managed package must belong to a group, including in a single-package repository. `deltra init` writes a `default` group covering every package so you can split it into product groups as the project grows.

```yaml
ignore: ["@acme/playground"]
publish:
  tool: npm
releases:
  strategy: group
groups:
  core:
    packages: ["@acme/*"]
    versioning: fixed
    releases:
      tag: "v{version}"
      makeLatest: true
```

## Agent Skill

Install the Deltra [Agent Skill](skills/deltra/SKILL.md) so coding agents can write Deltrafiles directly, choose semver bumps, and verify plans with `--dry-run`:

```sh
npx skills add bdbch/deltra
```

## Documentation

| Guide                                            | What it covers                                                |
| ------------------------------------------------ | ------------------------------------------------------------- |
| [Installation](docs/installation.md)             | Package managers, standalone binaries, requirements           |
| [Your first release](docs/README.md)             | End-to-end local walkthrough                                  |
| [Configuration](docs/configuration.md)           | Every `deltra.yaml` option and default                        |
| [Workspaces](docs/workspaces.md)                 | Fixed, linked, and independent groups, dependencies, catalogs |
| [Commands](docs/commands.md)                     | CLI commands, PR checks, JSON output                          |
| [Prereleases and snapshots](docs/prereleases.md) | Alpha/beta channels and PR snapshot builds                    |
| [Publishing](docs/publishing.md)                 | Registry uploads, dist-tags, release PRs, GitHub Releases     |
| [GitHub Actions](docs/github-actions.md)         | Copy-paste CI workflows and npm OIDC setup                    |
| [Changelogs](docs/changelogs.md)                 | Custom changelog and release PR formatters                    |
| [Migration](docs/migration.md)                   | Import from Changesets or Bumpy                               |
| [Compatibility](docs/compatibility.md)           | How Deltra compares to Changesets and Bumpy                   |
| [Troubleshooting](docs/troubleshooting.md)       | Fixes for common release errors                               |

## License

[MIT](LICENSE). For local development and contributing, see [CONTRIBUTING.md](CONTRIBUTING.md).
