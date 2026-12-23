# Your first release

Run Deltra from your project root (or workspace root in a monorepo). Every managed package needs a `name` and a valid SemVer `version` in `package.json`.

Already using Changesets or Bumpy? [Migrate existing notes first](migration.md) before running `init`.

## 1. Record a change

Start in a project with a package at `1.2.3`:

```sh
deltra init
deltra add --bump patch --summary "Fix a crash when the input is empty."
deltra check
deltra status
```

`deltra init` creates `deltra.yaml` with a `default` group matching every package. Adjust the groups to split packages that share a version policy or prerelease channel. `deltra status` prints `1.2.3 -> 1.2.4`. `package.json` is still `1.2.3`.

Commit `deltra.yaml` and the new Markdown file under `.deltra/` with your code.

In a monorepo, run `deltra add` interactively or pass `--package @acme/core` or `--group core`. One note can bump multiple packages at different levels:

```md
---
"@acme/core": minor
"@acme/web": patch
---

Allow empty input when creating a document.
```

## 2. Apply versions and changelogs

Start from a clean working tree so the release diff stays separate from feature work:

```sh
deltra version --dry-run
deltra version
deltra status
```

Deltra updates `package.json`, `CHANGELOG.md`, and your lockfile, then deletes the consumed notes. Review the diff and commit everything, including changes under `.deltra/`. The final `deltra status` prints `No pending releases.`

## 3. Publish

Nothing has been uploaded yet. Build your packages, then [publish the committed versions](publishing.md).

## Guides

- [Installation](installation.md)
- [Configuration](configuration.md)
- [Workspaces](workspaces.md)
- [Commands](commands.md)
- [Prereleases and snapshots](prereleases.md)
- [Publishing](publishing.md)
- [GitHub Actions](github-actions.md)
- [Changelogs](changelogs.md)
- [Migration](migration.md)
- [Compatibility](compatibility.md)
- [Troubleshooting](troubleshooting.md)
