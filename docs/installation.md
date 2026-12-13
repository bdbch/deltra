# Install Deltra

In a checkout of Deltra, build the executable with Bun.

```sh
bun install --frozen-lockfile
bun run build:binary
export PATH="$PWD/dist:$PATH"
```

This adds `deltra` to the current shell. On Windows, add the directory containing `dist/deltra.exe` to your path.

For a project dependency, run `npm pack` in the Deltra checkout. Replace `VERSION` with the version printed by npm. In your project, install the resulting tarball with `npm install -D /path/to/deltra-cli-VERSION.tgz`. Use `npx --no-install deltra` in place of `deltra` in the guides. The package requires Node.js 22 or later or Bun.

## Verify the installation

```sh
deltra --version
deltra --help
```

The standalone build includes its runtime. Install Git for branch comparisons and tags. For publishing, install npm and your project's package manager. [Try a local release](README.md).
