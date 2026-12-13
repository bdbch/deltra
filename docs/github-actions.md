# GitHub Actions

Install `@deltra/cli` as a locked dev dependency so CI runs the exact version you tested locally.

## 1. Require a release note on pull requests

Fetch full history so Deltra can compare the branch against the base branch. Skip `--since` on release PRs because they delete consumed notes.

```yaml
name: Release notes
on:
  pull_request:
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - name: Check release notes
        if: "!startsWith(github.head_ref, 'deltra/release')"
        env:
          BASE: ${{ github.base_ref }}
        run: ./node_modules/.bin/deltra check --since "origin/$BASE"
      - name: Check release PR
        if: startsWith(github.head_ref, 'deltra/release')
        run: ./node_modules/.bin/deltra check
```

See [examples/github-actions/check.yml](../examples/github-actions/check.yml) for a minimal PR check workflow.

## 2. Open or update release PRs

Run `deltra release-pr` on pushes to `main`. Allow GitHub Actions to create pull requests in your repository settings (**Settings**, then **Actions**, **General**, **Workflow permissions**).

```yaml
name: Release PR
on:
  push:
    branches: [main]
concurrency:
  group: deltra-release-pr
  cancel-in-progress: false
jobs:
  release-pr:
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - name: Create or update release PR
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          ./node_modules/.bin/deltra release-pr
```

Pass `--mode per-target` (or set `releasePr.mode: per-target` in `deltra.yaml`) to maintain separate release PRs per group or standalone package.

## 3. Publish with npm OIDC and GitHub Releases

Serialize publish jobs with `cancel-in-progress: false`. Always install, test, and build before running `deltra publish`.

For npm trusted publishing (OIDC) without `NPM_TOKEN`:

1. Configure your repository, workflow filename, and environment in npm's trusted publisher settings. Enable both publishing and dist-tag updates so Deltra can repair interrupted runs.
2. Set `publish.tool: npm` in `deltra.yaml` so Deltra packs workspace packages with pnpm, Yarn, or Bun and uploads tarballs with `npm`.
3. Grant `id-token: write` and use `npm >= 11.5.1`.

```yaml
name: Publish
on:
  workflow_dispatch:
concurrency:
  group: deltra-publish
  cancel-in-progress: false
jobs:
  publish:
    runs-on: ubuntu-latest
    environment: npm
    permissions:
      contents: write
      id-token: write
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
      - run: npm install --global npm@latest
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
      - name: Publish packages and GitHub Releases
        env:
          GH_TOKEN: ${{ github.token }}
        run: ./node_modules/.bin/deltra publish --github
```

Trigger this job after a release PR merges to `main`, or run it via `workflow_dispatch` on the merged commit. If a step fails halfway, re-run on the same commit: Deltra skips already published versions and repairs missing tags.

## Composite action

You can also run the installed CLI through Deltra's composite action. Pin it to a commit SHA. Write commands (`release-pr`, `publish`) default to `dry-run: "true"`.

| Input         | Default          | Description                                                                       |
| ------------- | ---------------- | --------------------------------------------------------------------------------- |
| `command`     | `check`          | `check`, `status`, `release-pr`, or `publish`.                                    |
| `since`       | unset            | Git ref for `check`.                                                              |
| `base`        | `main`           | Base branch for `release-pr`.                                                     |
| `branch`      | `deltra/release` | Release branch (or branch prefix in `per-target` mode).                           |
| `mode`        | unset            | `single` or `per-target` for `release-pr`.                                        |
| `group`       | unset            | Scope `release-pr` to one group.                                                  |
| `package`     | unset            | Scope `release-pr` to one package.                                                |
| `concurrency` | `4`              | Concurrent uploads for `publish`.                                                 |
| `github`      | `false`          | Push tags and create GitHub Releases during `publish`.                            |
| `dry-run`     | `true`           | Preview `release-pr` or `publish` without writing. Set `"false"` in trusted jobs. |
