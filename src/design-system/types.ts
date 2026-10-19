/**
 * Normalized design-system pack. Adapters (Material, Apple, future custom)
 * all produce this shape so the canvas never depends on a specific system.
 */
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
  }
  button: {
    height: number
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
