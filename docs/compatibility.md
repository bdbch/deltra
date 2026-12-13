# Compatibility

Deltra compares release plans with `@changesets/assemble-release-plan` 7.1.0 and `@varlock/bumpy` 1.19.0. These comparisons cover specific versioning rules. The CLIs and configuration files differ.

| Case                    | Deltra                                               | Matches    |
| ----------------------- | ---------------------------------------------------- | ---------- |
| Independent packages    | Each package receives its own strongest bump.        | Both       |
| Fixed group             | Every member receives the highest target.            | Both       |
| Linked group            | Only affected members release at the highest target. | Changesets |
| `workspace:*`           | A changed dependency requests a patch.               | Changesets |
| Incompatible peer major | The dependent requests a major.                      | Bumpy      |
| New channel             | The first counter is zero.                           | Bumpy      |

Deltra stores prerelease history in Git. Groups can ship stable, alpha and beta versions together. Bumpy's branch configuration does not carry over. [Plan your migration](migration.md) before enabling publishing.

Use Deltra snapshots in a disposable stable checkout. Changesets snapshot templates, custom publish commands, staged publishing and generation from commits are outside this workflow. Deltra reads pending notes from `.deltra/` after import.
