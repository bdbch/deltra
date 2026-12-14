# Changelog

## 1.0.0-alpha.3

- Add Tangled git forge provider supporting AT Protocol pull requests via `deltra release-pr` and tag-based releases via `deltra publish`.
- Add Codeberg, Forgejo, and Gitea provider support (`codeberg`, `forgejo`, `gitea`) for `release-pr` and `publish --release`, including self-hosted instance URLs and `CODEBERG_*` / `FORGEJO_*` / `GITEA_*` environment variables.
- Add support for merge requests and releases on GitLab.com and self-hosted GitLab instances.
- Add provider-agnostic git forge configuration (`provider` in `deltra.yaml`, `--provider` on `release-pr` and `publish`, and `--release` on `publish` with `--github` kept as a backwards-compatible alias), with GitHub as the default provider and support for custom API URLs and Git remotes.

## 1.0.0-alpha.2

- Remove .deltra/released.json tracking and automatically delete existing .deltra/released.json files on the next release.
- Rename .deltra/state.json to .deltra/prerelease.json and automatically migrate existing .deltra/state.json files on the next release.

## 1.0.0-alpha.1

- Fix empty waiver Deltrafiles not being consumed in `per-target` release PR mode by attaching pending waivers to the first active target PR.

## 1.0.0-alpha.0

- Initial release of Deltra for versioning, changelog generation, prereleases, snapshots, and publishing across JavaScript and TypeScript single packages and workspaces.
- Set `publish.tool` to `npm` to use npm trusted publishing while keeping Bun, pnpm or Yarn for workspace management.
- Pack pnpm, Yarn and Bun workspaces with their native package manager before uploading with `npm` when `publish.tool: npm` is set, so `workspace:` and `catalog:` ranges resolve cleanly under npm trusted publishing (OIDC). Add `publish.provenance` and `publishConfig.provenance` support, and surface sanitized stderr when pack, publish or dist-tag repair commands fail.
- Add scoped releases (`--group`, `--package`), configurable `releasePr.mode` (`single` or `per-target`) for per-group/per-package release PRs with partial multi-package note consumption and cross-target dependency propagation, and align `publish --github` to tag/release only published targets with readable group tag templates, rendered changelog bodies, and per-group `makeLatest`.

## 0.1.0-alpha.0

- Preview and apply JavaScript workspace releases with independent, fixed or linked packages. Each group can follow its own prerelease channel.
