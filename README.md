# Deltra

Deltra is a release management CLI for JavaScript and TypeScript projects.

## Initialize a project

Run these commands in the directory containing `package.json` or
`pnpm-workspace.yaml`. For a monorepo, use the workspace root.

```sh
deltra init --dry-run
deltra init
```

Deltra creates `deltra.yaml` and the `.deltra/` directory. It preserves
existing files. Add `--json` to either command for machine-readable output.

## Check the configuration

Run `deltra check` at the project root to validate the root manifest and
the structure of `deltra.yaml`. A missing or empty config uses the defaults.
This check does not yet resolve workspace packages or validate Deltrafiles.

```sh
deltra check --json
deltra check --schema > deltra.schema.json
```

To use the generated schema with the YAML language server, add
`# yaml-language-server: $schema=./deltra.schema.json` at the top of
`deltra.yaml`.

## Development

Use the Bun version in `package.json` to install dependencies and run the CLI.
The JavaScript build runs on Node.js 22 or newer and on Bun.

```sh
bun install
bun run dev --help
bun test
bun run typecheck
bun run lint
bun run format:check
```

## Builds

```sh
bun run build
node dist/cli.js --version

bun run build:binary
./dist/deltra --version
```

The JavaScript build is the `deltra` entry point in the npm package. The standalone
build includes Bun and targets the current platform. On Windows, run `dist/deltra.exe`.
