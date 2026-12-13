# Deltra

Deltra is a release management CLI for JavaScript and TypeScript projects.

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
