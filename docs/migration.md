# Move from Changesets or Bumpy

Start on a clean branch. Finish active prereleases with your current tool and pause its release workflow.

## Preview the import

Run this before `deltra init`. Deltra keeps an existing `deltra.yaml` and reports it in the warnings.

```sh
deltra migrate --dry-run --json
```

Deltra detects `.changeset/` or `.bumpy/`. If both exist, choose `--from changesets` or `--from bumpy`. Review `config`, `paths` and `warnings`.

| Source                                            | Import                                                                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Pending Markdown notes                            | Copy notes with package names and `patch`, `minor` or `major` bumps. Empty notes are valid.                                     |
| `.changeset/config.json` or `.bumpy/_config.json` | Convert `fixed`, `linked` and `ignore`; remaining packages go into an independent group. Review other settings in the warnings. |
| Bumpy `updateInternalDependencies: patch`         | Set `dependencyUpdates: always`. Check optional and peer updates.                                                               |
| Existing versions and changelogs                  | Leave them in place.                                                                                                            |

Nested directories, `pre.json`, unknown packages and unsupported bump types block the import. Resolve them in the source project and preview again. Recreate custom changelog logic as a [formatter](changelogs.md).

Both importers carry over `changedFilePatterns`. Bumpy projects with `skipNpmPublish` or `publishCommand` need explicit handling. Add affected packages to `publish.exclude` before importing. If you create `deltra.yaml` manually, copy the group and ignore settings from the preview too. Run custom publishing outside Deltra.

## Compare the plans

```sh
deltra migrate
deltra check
deltra status
deltra version --dry-run
```

Compare versions, notes and dependency edits with the old tool. Pay particular attention to [linked groups and peer dependencies](workspaces.md). Deltra's rules can produce different versions.

Commit `deltra.yaml` and `.deltra/`, including the import receipt. It prevents a second import of the same notes even after `version` consumes them. If an imported source file changes, Deltra reports a conflict. Reconcile the note manually.

The original files remain untouched. Replace the old scripts and CI jobs before removing the old configuration. Deltra reads new notes only from `.deltra/`.
