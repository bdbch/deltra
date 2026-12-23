# Commands

Run `deltra <command> --help` for flags. Use `--dry-run` with any command that writes. A preview skips custom formatters and lockfile generation. Publishing previews still read the registry and, when requested, remote Git tags.

| Command                                            | Result                                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `init`                                             | Create missing `deltra.yaml` (with a default group) and `.deltra/`. Preserve existing files. |
| `add`                                              | Write one Markdown note, called a Deltrafile.                                                |
| `check`                                            | Validate configuration, packages, notes and the release plan.                                |
| `status`                                           | Show proposed versions, reasons and range edits (`--group`, `--package`).                    |
| `version`                                          | Apply the plan locally and remove consumed notes (`--group`, `--package`).                   |
| [`release-pr`](publishing.md#release-pull-request) | Propose the same edits on your git forge (`--provider`, `--mode`, `--group`, `--package`).   |
| [`publish`](publishing.md)                         | Compare current manifests with the registry and publish missing versions.                    |
| [`migrate`](migration.md)                          | Copy pending notes and convert supported settings.                                           |

## Add a note

```sh
deltra add --since origin/main
deltra add --package @acme/core,@acme/web --bump minor --summary "Support CSV imports."
deltra add --group editor --bump patch --summary "Fix cursor placement after undo."
deltra add --empty --summary "Update test fixtures only."
```

`--since` preselects changed packages. In CI, with `--json` or without a terminal, supply the bump and summary yourself. Use `--package`, `--group` or `--since` to select packages in a workspace.

## Require a note in pull requests

Fetch the base branch and enough history to find its common ancestor with `HEAD`. Run this on feature branches.

```sh
deltra check --since origin/main
```

Each changed package must appear in a new or edited note. Local edits and untracked files count. Files under `.deltra/` and `deltra.yaml` do not count as package changes.

A **new empty note waives coverage for the entire diff**. It still goes through validation and leaves other releases intact. Use plain `deltra check` on release PRs because they remove the notes.

## Automate a decision

```sh
deltra status --json
deltra version --dry-run --json
```

Read one JSON object from stdout. Check the exit code first. A command error exits with code 1 and includes `error`. Responses include `schemaVersion` (currently `1`) and `command`. Warnings appear in `warnings` when present.

Use `releases` for version changes, `edits` for dependency edits and `consumed` for processed notes. To decide whether a release PR has work to do, inspect `paths` from `version --dry-run --json`. An empty note can be the only pending change.

For diagnostics, use `--verbose` without `--json`. Use `--no-color` to disable color.

## Agent Skill

For AI coding agents, install the [Deltra skill](../skills/deltra/SKILL.md) (`npx skills add bdbch/deltra`). It covers writing Deltrafiles directly without the interactive CLI, all commands and flags, and `--dry-run` verification.
