import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { baseOptions } from '@/lib/layout.shared';
import { Cards, Card } from 'fumadocs-ui/components/card';
import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="mx-auto flex w-full max-w-5xl flex-col items-center px-4 pb-16 pt-20 text-center md:pb-24 md:pt-28">
        <div className="mb-5 rounded-full border border-fd-border bg-fd-muted px-3 py-1 text-xs font-medium text-fd-muted-foreground">
          Alpha · Node.js 22+ · Bun
        </div>
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight text-fd-foreground md:text-6xl">
          Release management for modern monorepos
        </h1>
        <p className="mt-6 max-w-2xl text-base leading-7 text-fd-muted-foreground md:text-lg">
          Commit a short Markdown note with each change. Deltra calculates versions, updates
          internal dependencies and lockfiles, writes changelogs, opens release PRs, and publishes
          to npm.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/docs"
            className="rounded-lg bg-fd-primary px-4 py-2 text-sm font-medium text-fd-primary-foreground transition-opacity hover:opacity-90"
          >
            Get started
          </Link>
          <Link
            href="/docs/cli"
            className="rounded-lg border border-fd-border bg-fd-background px-4 py-2 text-sm font-medium transition-colors hover:bg-fd-muted"
          >
            CLI reference
          </Link>
        </div>
        <pre className="mt-8 overflow-x-auto rounded-lg border border-fd-border bg-fd-card px-4 py-2.5 text-sm text-fd-card-foreground">
          <code>pnpm add -D @deltra/cli@alpha</code>
        </pre>
      </section>

      <section className="mx-auto w-full max-w-5xl px-4 pb-20">
        <Cards className="md:grid-cols-2">
          <Card
            title="A guided workflow"
            description="Install Deltra, initialize your repository, record changes, review plans, and publish — step by step."
            href="/docs/quickstart"
          />
          <Card
            title="Groups and versioning"
            description="Independent, linked, and fixed groups, dependency propagation, workspace protocols, and catalogs."
            href="/docs/guide/workspaces"
          />
          <Card
            title="Prereleases and snapshots"
            description="Run alpha, beta, and stable channels side by side. Test pull requests with disposable snapshot builds."
            href="/docs/advanced/prereleases"
          />
          <Card
            title="Custom formatters"
            description="Customize package changelogs, root changelogs, and release PR bodies with a small typed API."
            href="/docs/advanced/changelogs"
          />
          <Card
            title="Multiple Git forges"
            description="GitHub, GitLab, Codeberg, Forgejo, Gitea, and Tangled — including self-hosted instances."
            href="/docs/advanced/providers"
          />
          <Card
            title="Complete CLI reference"
            description="Every command, flag, JSON response shape, exit code, and environment variable."
            href="/docs/cli"
          />
        </Cards>
      </section>
    </main>
  );
}
