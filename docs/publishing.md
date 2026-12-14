# Publishing

Deltra compares every managed, non-private package (outside `publish.exclude`) on disk with the registry and uploads only missing versions. Build your packages first.

## 1. Preview before uploading

Check out the release commit, install dependencies, run tests, and build. Then preview:

```sh
deltra publish --dry-run --json
```

Each package shows one action:

- `publish`: uploads a version not yet on the registry.
- `tag`: repairs a missing or outdated dist-tag on an already published version.
- `skip`: version and dist-tag already match the registry.

Verify `registry`, `version`, and `tag` in the preview. A dry run does not verify write permissions.

## 2. Publish

```sh
deltra publish
```

- Deltra publishes internal dependencies before dependents, up to 4 packages at a time (`--concurrency 1` to serialize).
- For scoped public packages, set `"publishConfig": { "access": "public" }` in `package.json`.
- By default, Deltra uploads with your workspace package manager. Set `publish.tool: npm` in [deltra.yaml](configuration.md) to pack with pnpm, Yarn, or Bun (resolving `workspace:` and `catalog:` ranges) and upload with `npm`. This is the recommended setup for npm OIDC trusted publishing (`npm >= 11.5.1`).
- For provenance attestations, set `publish.provenance: true` in `deltra.yaml`, `publishConfig.provenance: true` in `package.json`, or `NPM_CONFIG_PROVENANCE=true` (supported with `npm` and `pnpm`).

## Dist-tags

Stable versions default to `latest`. Prereleases such as `2.0.0-beta.3` default to their channel (`beta`).

Override priority (highest first): `--tag`, group `publish.tag`, project `publish.tag`, package `publishConfig.tag`, then the default.

Deltra rejects `latest` for prereleases and refuses to move an existing dist-tag backwards. Use an explicit tag such as `--tag legacy` for maintenance releases.

## Release pull request

Use `deltra release-pr` to review version bumps and changelogs in a pull request or a GitLab merge request. Run from a clean repository root at `<remote>/main` with a Git author and push access.

- GitHub (default) requires `GH_TOKEN` or `GITHUB_TOKEN` with `contents: write` and `pull-requests: write`.
- For GitLab, set `provider: gitlab` in `deltra.yaml` or pass `--provider gitlab`. Set `GITLAB_TOKEN` to a token that can create and update merge requests. See [GitLab configuration](configuration.md#gitlab) for self-hosted instances.
- For Tangled, set `provider: tangled` in `deltra.yaml`. Set `TANGLED_HANDLE` to your handle or DID and store `TANGLED_APP_PASSWORD` as a CI secret. Deltra reads the repository name from `provider.remote` (default `origin`). If the remote uses an alias, set `TANGLED_REPOSITORY` to `owner/repo`.
- For Codeberg, Forgejo, or Gitea, set `provider` in `deltra.yaml` or pass `--provider` with `codeberg`, `forgejo`, or `gitea`. Set the matching token (`CODEBERG_TOKEN`, `FORGEJO_TOKEN`, or `GITEA_TOKEN`). Deltra ignores variables for other providers.

For example, set `provider: { type: forgejo, url: "https://git.example.com" }` for a self-hosted Forgejo instance. `FORGEJO_API_URL` overrides `provider.url`, and `FORGEJO_REPOSITORY` overrides the remote's `owner/repository`. Use the same suffixes with `CODEBERG_` or `GITEA_` for those providers.

```sh
deltra release-pr --dry-run
deltra release-pr
deltra release-pr --provider github
deltra release-pr --provider tangled
deltra release-pr --mode per-target
deltra release-pr --group core
```

- Default mode (`single`) creates or updates `deltra/release` without checking it out. Use `--base` and `--branch` for other names.
- Use `--provider <name>` to override the git forge provider configured in `deltra.yaml`.
- `per-target` mode maintains one branch (`deltra/release/<target>`) and one PR per affected group or standalone package.
- Rerunning `release-pr` after a merge rebases remaining open release PRs onto the new `HEAD`.
- To customize the PR body, implement `formatReleasePr` in a [custom formatter](changelogs.md) and pass `--allow-formatter`.

## Git tags and forge releases

```sh
deltra publish --release --dry-run
deltra publish --release
deltra publish --github
```

- `--release` publishes to the registry and pushes Git tags. GitHub and GitLab also create releases. Use `--provider <name>` to override the configured provider. Tangled needs only Git push access for tagging. You can omit `TANGLED_HANDLE` and `TANGLED_APP_PASSWORD` from the publish job.
- For GitLab releases, Deltra uses `GITLAB_TOKEN` first and falls back to `CI_JOB_TOKEN` in GitLab CI. Git still needs permission to push tags.
- `--github` is a backwards-compatible alias for `--release --provider github`.
- `--git-tags` publishes and pushes tags without creating forge releases.
- Without either flag, Deltra leaves Git untouched.
- Only packages published in the current run (plus tags already pointing at `HEAD` during a retry) are tagged and released.

Configure group tags and `latest` behavior in `deltra.yaml`:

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

`strategy` accepts `none`, `package`, `group` (default when groups exist), or `project` (default otherwise). Group tag templates with `{version}` require all published members of that group to share one version (`fixed` or `linked`). GitHub Release bodies include entries from `CHANGELOG.md` when available. `makeLatest` is always `"false"` for prereleases.

## Retry an interrupted release

Stay on the same commit, fix the underlying issue, and rerun the same `deltra publish` command. Already published versions are skipped, and missing dist-tags or GitHub Releases are repaired.

See [GitHub Actions](github-actions.md) for CI workflows and [Troubleshooting](troubleshooting.md) for recovery details.
