# Prereleases and snapshots

## Run a beta

Set `prerelease: beta` on a group or at the top level. Add a minor note for a package at `1.2.3` and run `version`. Commit `.deltra/prerelease.json` with the manifests. It records the target version, counters and notes needed for the stable changelog.

| Next action                | Version after `deltra version` |
| -------------------------- | ------------------------------ |
| Apply the minor note       | `1.3.0-beta.0`                 |
| Add a patch note           | `1.3.0-beta.1`                 |
| Switch to `prerelease: rc` | `1.3.0-rc.0`                   |
| Set `prerelease: null`     | `1.3.0`                        |

A new channel starts at zero. Returning to a previous channel for the same target resumes its counter. Switching channels and finalizing need no new note. A group can override a global channel with `null` to stay stable.

If a merge restores a note already listed in prerelease state, remove the duplicate. For a different change, use a new filename.

If Deltra reports stale state, restore the matching manifests and state from the same commit before retrying.

## Test a pull request

The `snapshot` channel and its dotted subchannels are reserved. Use a disposable checkout with stable versions and a pending note. Choose a unique label starting with a letter. Use letters, numbers and hyphens.

```sh
deltra version --snapshot pr-42-abc123 --dry-run
deltra version --snapshot pr-42-abc123
deltra publish --snapshot pr-42-abc123 --dry-run --json
```

A minor change to `1.2.3` becomes `1.3.0-snapshot.pr-42-abc123.0`. Deltra updates manifests and the existing lockfile. It leaves notes, history and changelogs untouched.

Review the package list before running `deltra publish --snapshot pr-42-abc123`. The label check stops the command if the expected snapshot is missing. While snapshot versions are present, only those packages publish. The default dist-tag is `snapshot`. Git tags and GitHub Releases are disabled. Discard the checkout afterward. Use a fresh checkout for the next run.
