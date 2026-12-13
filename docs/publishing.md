# Publish a release

**Check every package in the preview.** Deltra compares all managed, non-private package versions outside `publish.exclude` on disk with the registry. This includes packages outside the last release plan. For [snapshots](prereleases.md), only snapshot packages are eligible. Build the project first.

## Before the first upload

1. Check out the commit containing the version changes. Install dependencies, run tests and build the packages.
2. Install npm (`>= 11.5.1` for OIDC trusted publishing) for registry lookups and dist-tag repairs, even with the standalone binary. Deltra uploads with the project's package manager by default. For npm trusted publishing across pnpm, Yarn and Bun monorepos, set `publish.tool: npm` in [deltra.yaml](configuration.md). Deltra packs each package with the workspace manager so `workspace:` and `catalog:` ranges resolve to SemVer ranges in the tarball, then uploads the archive with `npm`.
3. Use HTTPS outside loopback. Configure registry access for both tools. Deltra checks `publishConfig.registry`, then npm's scope registry, then the default registry. Keep native package manager settings consistent with this destination.
4. Review package contents, access and provenance settings. For scoped packages intended for everyone, set `publishConfig.access` to `public`. To require provenance attestations explicitly, set `publish.provenance: true` in [deltra.yaml](configuration.md), `publishConfig.provenance: true` in `package.json` or `NPM_CONFIG_PROVENANCE=true` (supported with `npm`, directly or via `publish.tool: npm`, and with `pnpm`).

```sh
deltra publish --dry-run --json
```

Check `registry`, `version` and `tag` in each row. `publish` uploads a missing version, `tag` repairs a dist-tag on an existing version and `skip` leaves the registry unchanged. A preview cannot confirm write permissions.

```sh
deltra publish
```

Deltra publishes required dependencies first, with up to four concurrent operations. Set `--concurrency 1` to serialize them. Unpublished dependency cycles and dependencies on private workspace members can block publishing.

## Choose a dist-tag

Stable versions default to `latest`. A prerelease such as `2.0.0-beta.3` defaults to `beta`. Override the default with `--tag`, a group's `publish.tag`, the project's `publish.tag` or the package's `publishConfig.tag`, in that order. A command-line override applies to every package.

Deltra rejects `latest` for prereleases and refuses to move a newer tag backwards. To publish an older maintenance line, preview it with a separate tag such as `--tag legacy`.

## GitHub release pull request

Use `release-pr` in place of `version` to review the generated files in a pull request. Start at a clean repository root with `HEAD` at `origin/main`. Configure a Git author, Git push access and `GH_TOKEN` or `GITHUB_TOKEN` with permission to write contents and pull requests.

```sh
deltra release-pr --dry-run
deltra release-pr
deltra release-pr --mode per-target
deltra release-pr --group review
```

Deltra creates or updates `deltra/release` without checking it out. Use `--base` and `--branch` for other names. Set `releasePr.mode: per-target` in `deltra.yaml` (or pass `--mode per-target`) to maintain one branch (`deltra/release/<target>`) and one PR per affected group or standalone package, or scope a single run with `--group` or `--package`. Keep release branches dedicated to Deltra. Merge a PR and publish from the resulting commit. Rerunning `release-pr` on the base branch rebases remaining open release PRs onto the new `HEAD`. To customize the PR body, implement `formatReleasePr` in a [custom formatter](changelogs.md) and pass `--allow-formatter`.

## Git tags and GitHub Releases

```sh
deltra publish --github --dry-run
deltra publish --github
```

These commands include registry publishing. Use `--git-tags` instead of `--github` to skip GitHub Releases while still pushing tags. Without either flag, Deltra leaves Git untouched.

Deltra only tags and creates GitHub Releases for packages published in the current run (plus any tags already pointing at `HEAD` when retrying an interrupted release). Unchanged packages already on the registry are not backfilled. Deltra leaves tags on other commits alone.

By default, package tags look like `v1.2.3` in a single package and `@acme/core@1.2.3` in a workspace. To configure readable group tags and release settings in a workspace, use `releases` and per-group `releases` overrides.

```yaml
releases:
  strategy: group
  tag: "{name}@{version}"
  groupTag: "{group}@{version}"
  makeLatest: false
groups:
  core:
    packages: ["@acme/core"]
    versioning: fixed
    releases:
      tag: "v{version}"
      makeLatest: true
```

`strategy` accepts `none`, `package`, `group` or `project`. The default is `group` when groups exist and `project` otherwise. Under `group`, configured groups use their `releases.tag` (or `releases.groupTag`, falling back to a hash tag when omitted) and standalone ungrouped packages use their package tag. Group tag templates with `{version}` require all published members of that group to share one version (`fixed` or `linked` versioning). GitHub Release bodies include the rendered changelog notes from `CHANGELOG.md` when available. `makeLatest` accepts `true`, `false` (default) or `"legacy"`, and is always `"false"` for prereleases.

## Retry a failed release

Keep the same checkout and flags. Fix the reported problem and rerun the preview. Uploads that succeeded remain on the registry. The next run skips them or repairs missing tags. If a registry already has incorrect package contents, release a new version.

If `version` fails while updating a lockfile, check the selected manager, registry access and any local patches or plugins. Deltra runs the manager in a temporary directory with manifests and lockfile settings. Other project files may be unavailable there.

See [GitHub Actions](github-actions.md) for CI setup and [troubleshooting](troubleshooting.md) for interrupted jobs.
