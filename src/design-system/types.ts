/**
 * Normalized design-system pack. Adapters (Material, Apple, Wireframe, future custom)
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
  }
  radius: {
    button: number
    field: number
    image: number
  }
  typography: {
    labelFontSize: number
    labelFontWeight: number | string
    buttonFontSize: number
    buttonFontWeight: number | string
    fieldFontSize: number
    /** The system's own type scale per role. Missing → Layr's neutral scale. */
    scale?: Record<TypeRole, TypeStyle>
  }
  button: {
    height: number
    /** 0 = filled / borderless (Material, Apple); >0 = wireframe outline */
    borderWidth: number
  }
  field: {
    height: number
    borderWidth: number
  }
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
