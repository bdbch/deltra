---
"@deltra/cli": minor
---

Add scoped releases (`--group`, `--package`), configurable `releasePr.mode` (`single` or `per-target`) for per-group/per-package release PRs with partial multi-package note consumption and cross-target dependency propagation, and align `publish --github` to tag/release only published targets with readable group tag templates, rendered changelog bodies, and per-group `makeLatest`.
