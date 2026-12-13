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

Serialize release jobs with a shared concurrency group and disable cancellation of running jobs. Install dependencies, run tests and build before [publishing](publishing.md). Configure registry authentication separately. For trusted publishing, configure the exact workflow and repository at the registry, grant the publishing job `id-token: write` and use a compatible native publisher.

The composite action runs the installed CLI. Pin the action to a reviewed commit. Set `command` to `check`, `status`, `release-pr` or `publish`. Inputs include `since`, `base`, `branch`, `concurrency` and `github`. Both write commands default to a preview. Set `dry-run: "false"` only in trusted jobs.
