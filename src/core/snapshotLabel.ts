/** Only versions created by version --snapshot have this exact prerelease shape. */
export function snapshotLabel(version: string) {
  return /^\d+\.\d+\.\d+-snapshot\.([a-zA-Z][a-zA-Z0-9-]*)\.0$/.exec(version)?.[1];
}
