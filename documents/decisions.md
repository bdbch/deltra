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

## Each prerelease channel starts at zero

Accepted on 2026-12-13.

For each target version, start a new channel's counter at zero. Switching
from `3.0.0-alpha.1` to beta produces `3.0.0-beta.0`. The next fix on beta
produces `3.0.0-beta.1`. The counter tracks releases on that channel only.

In the [prerelease tests](../tests/compatibility/prereleases.test.ts),
Bumpy starts beta at zero. The Changesets planner carries the alpha counter
forward and produces `3.0.0-beta.2`. Delt follows Bumpy for this transition.

## Internal dependency updates

Accepted on 2026-12-13.

Under the default `out-of-range` policy, these rules determine the minimum
bump for the package that declares the dependency. Keep any higher bump
requested by a deltfile.

| Change | Bump for the dependent package |
| --- | --- |
| A regular dependency declared as `workspace:*` changes version | Patch |
| A peer dependency receives a major release outside the declared range | Major |
| A development dependency changes version | None |
| An optional dependency moves outside the declared range | Patch |

Delt treats `workspace:*` as an exact version pin, so even a patch release
changes the version the dependent package requires.

The [dependency tests](../tests/compatibility/dependencies.test.ts) compare
the reference planners. Delt follows Changesets for `workspace:*` and Bumpy
for incompatible peer major releases.

## Dependency updates preserve release channels

Accepted on 2026-12-13.

Each package keeps its configured channel when a dependency changes.
An alpha package stays on alpha even if its dependency moves to beta.
The same rule applies in reverse. For stable dependency releases, apply
the usual SemVer rules on every channel.

Keep stable packages on compatible stable dependencies unless their declared
ranges explicitly allow the prerelease. For example, if core moves from
`2.0.0` to `2.1.0-alpha.0`, a stable extension that depends on `core@^2.0.0`
keeps its range and needs no release for that change.

If a planned release cannot satisfy a dependency under these rules, block
the release and report the affected package, dependency, range and version.

The [reference tests](../tests/compatibility/mixedChannels.test.ts) show how
Changesets and Bumpy handle a single channel per run. Delt resolves channels
separately so stable, alpha and beta packages can ship together.
