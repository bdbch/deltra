# Deltra

Deltra versions JavaScript and TypeScript packages. Commit a short Markdown note with each change. Deltra combines the notes, updates internal dependencies and writes changelogs. Publishing is a separate step.

```sh
deltra add
deltra status
deltra version --dry-run
```

[Get started](docs/README.md) · [Migrate from Changesets or Bumpy](docs/migration.md) · [Configure workspaces](docs/workspaces.md) · [Publish](docs/publishing.md)

## Development

Use the Bun version in `package.json`. The JavaScript build runs on Node.js 22 or later and on Bun.

```sh
bun install --frozen-lockfile
bun run dev --help
bun test
bun run typecheck
bun run lint
bun run format:check
bun run build
node dist/cli.js --version
bun run build:binary
./dist/deltra --version
```

Run `bun run test:distribution` to compare release plans from the packed CLI and the standalone executable.
