---
"@deltra/cli": patch
---

Fix empty waiver Deltrafiles not being consumed in `per-target` release PR mode by attaching pending waivers to the first active target PR.
