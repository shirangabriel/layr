export type TargetPlatform = 'mobile' | 'web' | 'desktop'

export const TARGET_PLATFORMS: TargetPlatform[] = ['mobile', 'web', 'desktop']

/**
 * How finished the design looks. Orthogonal to the design system:
 * `wireframe` = Layr's rough-sketch renderer (structure and flow only);
 * `hifi` = rendered through the chosen design system.
 */
export type Fidelity = 'wireframe' | 'hifi'
export const FIDELITIES: Fidelity[] = ['wireframe', 'hifi']

/**
 * Hi-fi look, saved with the project so agents can set it and every browser
 * sees the same thing. Missing fields mean "design-system default".
 */
export interface ProjectTheme {
  /** Design system pack id (`material`, `apple`, …). */
  designSystem?: string
  /** `#RRGGBB` primary override. */
  primaryColor?: string
  /** Google font id from `GOOGLE_FONTS`; missing = the design system's font. */
  font?: string
}

/**
 * How the canvas opens for anyone reviewing this project. Missing fields mean on: reviewers
 * see every screen state and the full length of scrolling screens. A browser's own toggle wins.
 */
export interface ProjectReviewView {
  /** Every screen state inline to the right of its screen. */
  showStates?: boolean
  /** Frames grow to fit their content instead of stopping at the device height. */
  fullLength?: boolean
}

/** The project's review view with defaults filled in. */
export function reviewDefaults(review: ProjectReviewView | undefined): Required<ProjectReviewView> {
  return { showStates: review?.showStates ?? true, fullLength: review?.fullLength ?? true }
}

export interface ProjectMeta {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  /** Platforms this project designs for (≥1). Missing → `['mobile']`. */
  platforms?: TargetPlatform[]
  /** Which platform layout is shown/edited. Must be in `platforms`. */
  activePlatform?: TargetPlatform
  /** Missing → `hifi` (projects created before fidelity existed). */
  fidelity?: Fidelity
  theme?: ProjectTheme
  /** Review views the canvas opens with (see `ProjectReviewView`). */
  review?: ProjectReviewView
}

export interface ActiveProjectState {
  activeId: string
  recents: string[]
}

export function normalizeProjectMeta(meta: ProjectMeta): ProjectMeta & {
  platforms: TargetPlatform[]
  activePlatform: TargetPlatform
  fidelity: Fidelity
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
  const fidelity: Fidelity = meta.fidelity === 'wireframe' ? 'wireframe' : 'hifi'
  return { ...meta, platforms, activePlatform, fidelity }
}

export function preferredActivePlatform(
  platforms: TargetPlatform[],
): TargetPlatform {
  if (platforms.includes('mobile')) return 'mobile'
  return platforms[0] ?? 'mobile'
}
