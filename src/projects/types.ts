export type TargetPlatform = 'mobile' | 'web' | 'desktop'

export const TARGET_PLATFORMS: TargetPlatform[] = ['mobile', 'web', 'desktop']

export interface ProjectMeta {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  /** Platforms this project designs for (≥1). Missing → `['mobile']`. */
  platforms?: TargetPlatform[]
  /** Which platform layout is shown/edited. Must be in `platforms`. */
  activePlatform?: TargetPlatform
}

export interface ActiveProjectState {
  activeId: string
  recents: string[]
}

export function normalizeProjectMeta(meta: ProjectMeta): ProjectMeta & {
  platforms: TargetPlatform[]
  activePlatform: TargetPlatform
} {
  const raw = meta.platforms?.filter((p) =>
    TARGET_PLATFORMS.includes(p),
  )
  const platforms =
    raw && raw.length > 0 ? [...new Set(raw)] : (['mobile'] as TargetPlatform[])
  const activePlatform =
    meta.activePlatform && platforms.includes(meta.activePlatform)
      ? meta.activePlatform
      : platforms.includes('mobile')
        ? 'mobile'
        : platforms[0]!
  return { ...meta, platforms, activePlatform }
}

export function preferredActivePlatform(
  platforms: TargetPlatform[],
): TargetPlatform {
  if (platforms.includes('mobile')) return 'mobile'
  return platforms[0] ?? 'mobile'
}
