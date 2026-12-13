# Your first release

Run Deltra at the project root. For a workspace, use the directory that declares the workspaces. Each managed package needs a name and a SemVer version.

Already using Changesets or Bumpy? [Import pending releases](migration.md) before running `init`.

[Install Deltra](installation.md) and open your project root.

## Record a change

For a single package at `1.2.3`, try a patch.

```sh
deltra init
deltra add --bump patch --summary "Fix a crash when the input is empty."
deltra check
deltra status
```

Expect `1.2.3 -> 1.2.4`. The version in `package.json` is still `1.2.3`. Commit `deltra.yaml` and the new Markdown file in `.deltra/` with your code. Keep `.deltra/released.json` under version control after the first release. Deltra uses these filenames to detect notes restored by a merge.

In a workspace, run `deltra add` to pick packages or pass `--package @acme/core`. You can edit the note before committing. The same note can request different bumps for different packages.

```md
---
"@acme/core": minor
"@acme/web": patch
---

Allow empty input when creating a document.
```

## Apply the release

Start with a clean working tree so you can review the release separately.

```sh
deltra version --dry-run
deltra version
deltra status
```

Review the manifests, changelogs and existing lockfile. Deltra removes the notes it used. Commit the whole diff, including changes under `.deltra/`. The last command should print `No pending releases.`

Nothing has been uploaded. [Publish the committed versions](publishing.md) when you're ready.

## Guides

- [Configuration](configuration.md)
- [Prereleases and snapshots](prereleases.md)
- [GitHub Actions](github-actions.md)
- [Compatibility](compatibility.md)
- [Troubleshooting](troubleshooting.md)

- [Commands and pull request checks](commands.md)
- [Workspaces and dependency updates](workspaces.md)
- [Changelog formatters](changelogs.md)
- [Registry publishing and GitHub automation](publishing.md)
- [Migration from Changesets or Bumpy](migration.md)
