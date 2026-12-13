# Contributing to Deltra

Use the Bun version listed in `package.json`. The JavaScript build runs on Node.js 22 or later and on Bun.

## Local setup

```sh
bun install --frozen-lockfile
bun run dev --help
```

## Checks and builds

```sh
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

## Test a local build in another project

Build a standalone binary and add `dist/` to `PATH`:

```sh
bun run build:binary
export PATH="$PWD/dist:$PATH"
```

Or pack the npm package and install the tarball in another repository:

```sh
npm pack
# In the target repository:
npm install -D /path/to/deltra-cli-VERSION.tgz
```

## How Deltra releases itself

On each push to `main`, [publish.yml](.github/workflows/publish.yml) runs the full test suite. When the version is unchanged, `deltra release-pr` collects pending notes into a pull request from `deltra/release`.

After reviewing and merging the release PR, the workflow checks that the merge commit came from `deltra/release` in this repository. Only then does `deltra publish --github` upload `@deltra/cli` to npm, push the tag, and create the GitHub Release. A separate job attaches the compiled binaries and checksums.

The npm trusted publisher uses the `npm` environment and `publish.yml`, restricted to `main`, with both publishing and dist-tag updates enabled so Deltra can repair interrupted releases.
