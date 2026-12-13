---
"@deltra/cli": minor
---

Pack pnpm, Yarn and Bun workspaces with their native package manager before uploading with `npm` when `publish.tool: npm` is set, so `workspace:` and `catalog:` ranges resolve cleanly under npm trusted publishing (OIDC). Add `publish.provenance` and `publishConfig.provenance` support, and surface sanitized stderr when pack, publish or dist-tag repair commands fail.
