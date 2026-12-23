# Configuration

Put `deltra.yaml` in your project or workspace root. Define at least one group and assign every managed package to a group, even in a single-package repository. `deltra init` creates a `default` group with `packages: ["**"]`. Add only the options you need.

```yaml
changedFilePatterns: ["src/**", "package.json", "!**/*.test.ts"]
ignore: ["@acme/docs"]
publish:
  tool: npm
  exclude: ["@acme/playground"]
releasePr:
  mode: per-target
releases:
  strategy: group
  groupTag: "{group}@{version}"
  makeLatest: false
groups:
  core:
    packages: ["@acme/*"]
    versioning: fixed
    releases:
      tag: "v{version}"
      makeLatest: true
  beta-plugins:
    packages: ["@acme/plugin-*"]
    versioning: linked
    prerelease: beta
    publish:
      tag: next
```

## Project options

| Option                | Default        | Effect                                                                                                                         |
| --------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `prerelease`          | `null`         | Prerelease channel such as `alpha` or `beta`. Set `null` for stable releases.                                                  |
| `dependencyUpdates`   | `out-of-range` | `out-of-range` bumps dependents only when a range breaks. `always` bumps dependents on any internal release.                   |
| `includeRoot`         | auto           | Include or exclude the workspace root package. By default, a named, non-private root is included.                              |
| `ignore`              | `[]`           | Package names or globs removed from Deltra completely. Managed packages cannot use `workspace:` to depend on ignored packages. |
| `changedFilePatterns` | all files      | Relative globs counted by `check --since` and `add --since`. Negations (`!`) win.                                              |
| `formatter`           | built-in       | Path to a [custom changelog and release PR formatter](changelogs.md).                                                          |
| `provider`            | `github`       | Provider name (`github`, `codeberg`, `forgejo`, `gitea`, `tangled`, `gitlab`) or object `{ type, url?, remote?, pdsUrl? }`.    |

## Groups (`groups.<name>`)

Each managed package must belong to exactly one group, and `groups` must contain at least one group. Ignored packages are exempt. Group values override top-level project values. Use `["@acme/*", "!@acme/preview"]` to exclude packages from a glob; excluded packages need another group or `ignore`. See [Workspaces](workspaces.md) for versioning rules.

| Option                | Default               | Effect                                                                                                       |
| --------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `packages`            | required              | Package names or globs in the group. Must include at least one positive pattern. Prefix with `!` to exclude. |
| `versioning`          | `independent`         | `independent`, `linked`, or `fixed`.                                                                         |
| `prerelease`          | project default       | Channel for this group. Set `null` to keep the group stable when a global channel is set.                    |
| `dependencyUpdates`   | project default       | `out-of-range` or `always`.                                                                                  |
| `publish.tag`         | project default       | Registry dist-tag for this group.                                                                            |
| `releases.tag`        | `releases.groupTag`   | Git tag template for this group's GitHub Release. Must include `{version}`.                                  |
| `releases.makeLatest` | `releases.makeLatest` | `true`, `false`, or `"legacy"`. Always `"false"` for prereleases.                                            |

## Publishing (`publish`)

| Option               | Default             | Effect                                                                                                            |
| -------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `publish.tool`       | workspace manager   | Set `npm` to upload with npm while keeping pnpm, Yarn, or Bun for packing. Recommended for npm OIDC in monorepos. |
| `publish.tag`        | `latest` or channel | Default npm dist-tag for all packages.                                                                            |
| `publish.provenance` | unset               | `true` or `false`. Package `publishConfig.provenance` overrides it. Explicit `true` requires `npm` or `pnpm`.     |
| `publish.exclude`    | `[]`                | Package names or globs that still receive versions and changelogs, but never publish or get tags.                 |

## Git forge provider (`provider`)

By default, Deltra uses GitHub (`provider: github`) and the `origin` Git remote. Configure `provider` explicitly when targeting a self-hosted API endpoint or a different Git remote:

```yaml
provider:
  type: github
  url: https://github.example.com/api/v3
  remote: upstream
groups:
  main:
    packages: ["**"]
```

| Option            | Default  | Effect                                                                                  |
| ----------------- | -------- | --------------------------------------------------------------------------------------- |
| `provider.type`   | `github` | Choose `github`, `codeberg`, `forgejo`, `gitea`, `tangled`, or `gitlab`.                |
| `provider.url`    | unset    | Optional HTTP(S) API or instance URL for self-hosted forges (no embedded credentials).  |
| `provider.remote` | `origin` | Git remote name used when pushing release branches, tags, and resolving the repository. |
| `provider.pdsUrl` | auto     | For Tangled, override the personal data server (PDS) discovered from your DID.          |

For Tangled, `TANGLED_PDS_URL` overrides `provider.pdsUrl` and `TANGLED_URL` overrides `provider.url`. Deltra uses `https://api.tangled.org` for `https://tangled.org`. For other instances, it uses the site URL for API requests unless you set `TANGLED_API_URL`.

### GitLab

Use `provider: gitlab` for GitLab.com. For a self-hosted instance, set the instance URL or the full API v4 URL.

```yaml
provider:
  type: gitlab
  url: https://gitlab.example.com
groups:
  main:
    packages: ["**"]
```

Deltra checks `GITLAB_API_URL`, `GITLAB_URL`, `provider.url`, `CI_API_V4_URL`, and `CI_SERVER_URL` in that order. If none are set, it uses `https://gitlab.com/api/v4`. Set `GITLAB_API_URL` to the full API URL, including `/api/v4`.

Set `GITLAB_PROJECT` to a project path such as `group/subgroup/project` or a numeric project ID. Otherwise, Deltra checks `CI_PROJECT_PATH`, then `CI_PROJECT_ID`, then the configured Git remote.

## Release PRs (`releasePr`) and Releases (`releases`)

| Option                | Default                            | Effect                                                                                                                   |
| --------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `releasePr.mode`      | `single`                           | `single` opens one PR (`deltra/release`). `per-target` opens one branch and PR per affected group or standalone package. |
| `releases.strategy`   | `group` or `project`               | `none`, `package`, `group`, or `project`. Defaults to `group` when groups exist, otherwise `project`.                    |
| `releases.tag`        | `v{version}` or `{name}@{version}` | Package tag template. Must include `{version}` (and `{name}` in a monorepo).                                             |
| `releases.groupTag`   | hash tag                           | Default group tag template, such as `{group}@{version}`. Requires `fixed` or `linked` versioning.                        |
| `releases.makeLatest` | `false`                            | Marks GitHub Releases as latest (`true`, `false`, or `"legacy"`). Always `"false"` for prereleases.                      |

## Editor autocomplete

Generate a JSON Schema for `deltra.yaml`:

```sh
deltra check --schema > deltra.schema.json
```

Add this comment to the top of `deltra.yaml`:

```yaml
# yaml-language-server: $schema=./deltra.schema.json
groups:
  main:
    packages: ["**"]
```
