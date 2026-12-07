/**
 * Normalized design-system pack. Adapters (Material, Apple, Wireframe, custom)
 * all produce this shape so the canvas never depends on a specific system.
 */

/** Recommended primary swatch for a design system (shown in the primary picker). */
export interface PrimarySwatch {
  id: string
  label: string
  value: string
  /** Optional explicit on-primary; otherwise contrast is derived */
  onPrimary?: string
}

/** Semantic text roles used by layout-tree `Text.role` (see scene/tree/types.ts). */
export type TypeRole = 'display' | 'title' | 'headline' | 'body' | 'label' | 'caption'

/** One step of a design system's type scale (px). */
export interface TypeStyle {
  size: number
  weight: number
  lineHeight: number
  letterSpacing?: number
}

export interface DesignTokens {
  /** CSS font-family stack for mockups */
  fontFamily: string
  /** Default Google Font id from the catalog (loaded on demand) */
  googleFontId?: string
  color: {
    primary: string
    onPrimary: string
    surface: string
    onSurface: string
    onSurfaceVariant: string
    outline: string
    fieldBackground: string
    placeholder: string
    imagePlaceholder: string
    imagePlaceholderBorder: string
    imageCaption: string
    secondary: string
    onSecondary: string
    tertiary: string
    onTertiary: string
    primaryContainer: string
    onPrimaryContainer: string
    secondaryContainer: string
    onSecondaryContainer: string
    surfaceContainerLow: string
    surfaceContainer: string
    surfaceContainerHigh: string
    outlineVariant: string
    error: string
    onError: string
    errorContainer: string
    onErrorContainer: string
    success: string
    onSuccess: string
    warning: string
    onWarning: string
    /** Custom semantic roles (e.g. per-status colours), from a custom design system. */
    custom?: Record<string, { color: string; on: string }>
  }
  radius: {
    button: number
    field: number
    image: number
    card: number
    chip: number
    sheet: number
  }
  /** CSS box-shadow per elevation level. */
  elevation: { 0: 'none'; 1: string; 2: string; 3: string }
  typography: {
    labelFontSize: number
    labelFontWeight: number | string
    buttonFontSize: number
    buttonFontWeight: number | string
    fieldFontSize: number
    /** The system's own type scale per role. */
    scale: Record<TypeRole, TypeStyle>
  }
  button: {
    height: number
    /** 0 = filled / borderless (Material, Apple); >0 = wireframe outline */
    borderWidth: number
  }
  field: {
    height: number
    borderWidth: number
    style: 'filled' | 'outlined'
  }
  card: { style: 'elevated' | 'filled' | 'outlined' }
  /** Minimum touch target in px (Material 48dp, Apple 44pt). Icon buttons and toggles use it. */
  touchTarget: number
  /**
   * Scrim behind modals (BottomSheet, Dialog): a colour at an opacity, plus an optional backdrop
   * blur in px (0 = none). The colour has to work on its own: blur behind windows is Android 12+
   * (API 31) and often off on low-end devices or in battery saver.
   */
  scrim: { color: string; opacity: number; blur: number }
}

export interface DesignSystemPack {
  id: string
  name: string
  /** Adapter that produced this pack */
  adapterId: string
  tokens: DesignTokens
  /** Suggested primary colors for this system (first entry matches pack default) */
  recommendedPrimaries: PrimarySwatch[]
}

/**
 * Pluggable adapter: points at a source (built-in ignore source for now;
 * custom adapters later accept JSON/URL/etc. and adapt into a pack).
 */
export interface DesignSystemAdapter {
  id: string
  name: string
  adapt: (source?: unknown) => DesignSystemPack
}
