export const ASSET_PREFIX = 'asset:'

/** URL for an image source: `asset:<name>` → the active project's asset; anything else unchanged. */
export function assetUrl(src: string): string {
  return src.startsWith(ASSET_PREFIX) ? `/api/v1/assets/${encodeURIComponent(src.slice(ASSET_PREFIX.length))}` : src
}
