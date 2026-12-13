# Release decisions

## Linked groups share a target version

Accepted on 2026-12-13 for stable releases.

For a linked group, apply the highest requested bump to the highest current
version in the entire group. Release only the affected packages. An unchanged
member can set the baseline without receiving a release.

This keeps the released packages on the same version even when their starting
versions differ. Applying the same bump to each package separately would
preserve that difference.

| Package | Current | Request | Delt and Changesets | Bumpy |
| --- | --- | --- | --- | --- |
| core | 1.2.3 | patch | 2.1.0 | 1.3.0 |
| react | 1.4.0 | minor | 2.1.0 | 1.5.0 |
| vue | 2.0.0 | none | No release | No release |

With the same inputs, a fixed group releases all three packages at 2.1.0.
Independent versioning releases core at 1.2.4 and react at 1.5.0.

The [reference tests](../tests/compatibility/versioning.test.ts) compare
`@changesets/assemble-release-plan` 7.1.0 and `@varlock/bumpy` 1.19.0.
The Delt column describes the intended behavior.
