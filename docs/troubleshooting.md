# Troubleshooting

## A note was already released

Check the filename against `.deltra/released.json` and `.deltra/state.json`. Remove a duplicate restored by a merge. Use `deltra add` for a genuinely new change.

## A stable package would publish a prerelease dependency

A workspace shorthand can resolve to the current prerelease when the package manager packs it. Wait until the dependency is stable, use an explicit range that accepts the published stable version, or release the dependent on a prerelease channel too.

## A publish stopped halfway

Keep the same checkout. Check registry permissions, then rerun `deltra publish --dry-run --json` with the same flags. Confirm the remaining uploads and tag changes before retrying. An interrupted process can leave a local lock. Verify that the process ID in the reported file is no longer active before removing that lock.

## A release tag points to another commit

Compare the remote tag with the release commit. Retry from the original commit if the release was interrupted. Stop if the tag belongs to another release. Check the version and tag template before creating a new release.

## A release PR cannot update its branch

Start from a clean checkout of the current remote base. If someone edited the release branch manually, review their commits and choose a new `--branch`. Deltra refuses to replace an unrecognized branch.
