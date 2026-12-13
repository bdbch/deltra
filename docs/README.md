# Your first release

Run Deltra at the project root. For a workspace, use the directory that declares the workspaces. Each managed package needs a name and a SemVer version.

Already using Changesets or Bumpy? [Import pending releases](migration.md) before running `init`.

## Install from source

In a checkout of Deltra, build the executable with Bun.

```sh
bun install --frozen-lockfile
bun run build:binary
export PATH="$PWD/dist:$PATH"
```

This adds `deltra` to the current shell. On Windows, add the directory containing `dist/deltra.exe` to your path.

For a project dependency, run `npm pack` in the Deltra checkout. In your project, install the resulting tarball with `npm install -D /path/to/deltra-cli-0.0.0.tgz`. Use `npx --no-install deltra` in place of `deltra` below. The package requires Node.js 22 or later or Bun.

## Record a change

Switch to your project. For a single package at `1.2.3`, try a patch.

```sh
deltra init
deltra add --bump patch --summary "Fix a crash when the input is empty."
deltra check
deltra status
```

Expect `1.2.3 -> 1.2.4`. The version in `package.json` is still `1.2.3`. Commit `deltra.yaml` and the new Markdown file in `.deltra/` with your code.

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

- [Commands and pull request checks](commands.md)
- [Workspaces, dependency updates and prereleases](workspaces.md)
- [Changelog formatters](changelogs.md)
- [Registry publishing and GitHub automation](publishing.md)
- [Migration from Changesets or Bumpy](migration.md)
