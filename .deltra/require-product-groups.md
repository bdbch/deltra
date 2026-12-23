---
"@deltra/cli": major
---

Require at least one configured group and assign every managed package to a group, including in single-package repositories. Group package selections support `!` exclusions such as `["@package/package-*", "!@package/package-very-special"]`, `deltra init` creates a default group, and migration assigns remaining packages to an independent group.
