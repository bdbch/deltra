# Deltra documentation

The documentation site is built with [Fumadocs](https://fumadocs.dev) on Next.js.

## Development

```sh
cd apps/docs
bun install
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Content

Pages live in `content/docs`. Folder navigation is configured with `meta.json` files.

```sh
bun run types:check
bun run build
```

## Hosting

The site is a standard Next.js application and can be deployed with Coolify.

- Base directory: `apps/docs`
- Install command: `bun install --frozen-lockfile`
- Build command: `bun run build`
- Start command: `bun run start`
- Port: `3000` (set `PORT` in Coolify when using a different port)
