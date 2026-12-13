# GitHub Actions

Install Deltra as a locked development dependency. Use a read-only job for pull requests. Fetch the full history and compare against the base branch.

```yaml
- name: Check release notes
  env:
    BASE: ${{ github.base_ref }}
  run: ./node_modules/.bin/deltra check --since "origin/$BASE"
```

For the release PR itself, run `deltra check` without `--since`. It removes processed notes. The repository includes a complete example in `examples/github-actions/check.yml`.

## Prepare a release PR

Use a trusted push to your base branch. Configure a Git author and authenticated Git pushes. Grant that job write access to contents and pull requests. Pass `GITHUB_TOKEN` to the `release-pr` step. Run `deltra release-pr --dry-run` first to inspect the proposed edits.

## Publish from a reviewed commit

Serialize release jobs with a shared concurrency group and disable cancellation of running jobs. Install dependencies, run tests and build before [publishing](publishing.md). Configure registry authentication separately.

For npm trusted publishing (OIDC) without `NPM_TOKEN`, configure the exact repository, workflow filename and environment at npm, and grant the publishing job `id-token: write`. Install `npm >= 11.5.1` (used for both uploads and `npm dist-tag add` repairs) and set `publish.tool: npm` in [deltra.yaml](configuration.md). In pnpm, Yarn and Bun monorepos, Deltra packs each package with the workspace manager so `workspace:` and `catalog:` ranges resolve to SemVer ranges, then publishes the tarball with `npm` and provenance. If a publish or dist-tag repair fails, Deltra prints sanitized stderr from npm or the package manager.

The composite action runs the installed CLI. Pin the action to a reviewed commit. Set `command` to `check`, `status`, `release-pr` or `publish`. Inputs include `since`, `base`, `branch`, `mode`, `group`, `package`, `concurrency` and `github`. Both write commands default to a preview. Set `dry-run: "false"` only in trusted jobs.

## How Deltra releases itself

On each push to `main`, [publish.yml](https://github.com/bdbch/deltra/blob/main/.github/workflows/publish.yml) runs the full test suite. When the version is unchanged, `deltra release-pr` collects pending notes into a PR from `deltra/release`. Allow GitHub Actions to create pull requests in the repository settings.

Review the version and changelog, then merge the PR. The workflow checks that the merge commit came from the release branch in this repository. Only then can `deltra publish --github` upload the CLI to npm, push the tag and create the GitHub Release. A separate job attaches the binaries and checksums.

The npm [trusted publisher](https://docs.npmjs.com/trusted-publishers/) uses the `npm` environment and `publish.yml`. Allow both publishing and dist-tag updates so Deltra can repair an interrupted release. Restrict the environment to `main`.

If a step fails, fix the cause and re-run the failed jobs on the original commit. Deltra skips versions already on npm. The upload job keeps matching assets and stops if an existing file has a different checksum.
