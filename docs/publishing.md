# Publish a release

**Check every package in the preview.** Deltra compares all managed, non-private package versions on disk with the registry. This includes packages outside the last release plan. It does not build your project.

## Before the first upload

1. Check out the commit containing the version changes. Install dependencies, run tests and build the packages.
2. Install npm for registry lookups and tag updates, even with the standalone binary. Install the project's package manager for uploads.
3. Configure registry access for both tools. Deltra checks `publishConfig.registry`, then npm's scope registry, then the default registry. Keep native package manager settings consistent with this destination.
4. Review package contents and access settings. For scoped packages intended for everyone, set `publishConfig.access` to `public`.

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
```

Deltra creates or updates `deltra/release` without checking it out. Use `--base` and `--branch` for other names. Keep the release branch dedicated to Deltra. Merge the PR and publish from the resulting commit.

## Git tags and GitHub Releases

```sh
deltra publish --github --dry-run
deltra publish --github
```

These commands include registry publishing. Use `--git-tags` instead of `--github` to skip GitHub Releases while still pushing tags. Without either flag, Deltra leaves Git untouched.

Missing package tags point at `HEAD`, even for versions already on the registry. Check the preview before adopting this in an existing repository. Deltra leaves tags on other commits alone.

By default, package tags look like `v1.2.3` in a single package and `@acme/core@1.2.3` in a workspace. To create one GitHub Release per package in a workspace, use this configuration.

```yaml
releases:
  strategy: package
  tag: "{name}@{version}"
```

`strategy` accepts `none`, `package`, `group` or `project`. The default is `group` when groups exist and `project` otherwise. Group and project releases in workspaces use additional tags derived from the package list. Release bodies list package versions.

## Retry a failed release

Keep the same checkout and flags. Fix the reported problem and rerun the preview. Uploads that succeeded remain on the registry. The next run skips them or repairs missing tags. If a registry already has incorrect package contents, release a new version.

If `version` fails while updating a lockfile, check the selected manager, registry access and any local patches or plugins. Deltra runs the manager in a temporary directory with manifests and lockfile settings. Other project files may be unavailable there.

## GitHub Actions

After checkout with full history and installation of local dependencies, a feature PR can run this step without publishing credentials.

```yaml
- name: Check release notes
  env:
    BASE: ${{ github.base_ref }}
  run: ./node_modules/.bin/deltra check --since "origin/$BASE"
```

Run release jobs only on trusted commits. Use a single publishing job at a time. For a release PR job, set Git author details and pass the GitHub token to the `release-pr` step. For publishing, configure authentication for the native package manager separately.

The composite action in the Deltra repository wraps the locally installed CLI. Pin it to a reviewed commit. It accepts `command` (default `check`), `since`, `dry-run` and `github`. For `release-pr` and `publish` it defaults to a preview. Set `dry-run: "false"` explicitly to write.
