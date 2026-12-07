/**
 * The scrim behind a BottomSheet or Dialog. The theme's `scrim` token is the default; a node's
 * `scrim` prop picks a strength or tunes it:
 *   true | 'default'  the theme scrim
 *   'strong'          darker, for busy screens behind the modal
 *   'blur'            the theme colour plus a backdrop blur ("frosted glass")
 *   false             no scrim
 *   { color?, opacity?, blur? }  colour role, opacity 0–1, blur px
 * Wireframes stay neutral: they keep the sketch ink colour whatever the role.
 */
import type { DesignTokens } from '../../design-system/types.ts'

export const SCRIM_PRESETS = ['default', 'strong', 'blur'] as const
/** Blur used by `'blur'` when the theme has none of its own. */
export const DEFAULT_SCRIM_BLUR = 16
export const MAX_SCRIM_BLUR = 64

/** Sketch scrim: the pencil ink, lightly. */
const SKETCH_SCRIM = { color: '#2B2A27', opacity: 0.12, blur: 0 }

export interface ResolvedScrim {
  /** CSS colour for the layer behind the modal. */
  background: string
  /** Backdrop blur in px (0 = none). */
  blur: number
}

function rgba(hex: string, opacity: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const n = parseInt(m[1]!, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${+opacity.toFixed(3)})`
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** A colour role of the pack (`onSurface`, `primary`, a custom role…), or undefined. */
function roleColor(role: unknown, t: DesignTokens): string | undefined {
  if (typeof role !== 'string') return undefined
  if (role === 'scrim') return t.scrim.color
  const builtIn = (t.color as unknown as Record<string, unknown>)[role]
  if (typeof builtIn === 'string') return builtIn
  return t.color.custom?.[role]?.color
}

export function resolveScrim(value: unknown, t: DesignTokens, sketch = false): ResolvedScrim {
  if (value === false) return { background: 'transparent', blur: 0 }
  const base = sketch ? SKETCH_SCRIM : t.scrim
  let { color, opacity, blur } = base
  if (value === 'strong') opacity = Math.min(0.72, opacity + 0.24)
  else if (value === 'blur') blur = base.blur || DEFAULT_SCRIM_BLUR
  else if (value && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as { color?: unknown; opacity?: unknown; blur?: unknown }
    if (!sketch) color = roleColor(o.color, t) ?? color
    if (typeof o.opacity === 'number' && Number.isFinite(o.opacity)) opacity = clamp(o.opacity, 0, 1)
    if (typeof o.blur === 'number' && Number.isFinite(o.blur)) blur = clamp(o.blur, 0, MAX_SCRIM_BLUR)
  }
  return { background: rgba(color, opacity), blur }
}

/** Lint: what's wrong with a `scrim` value, or null. Colour roles are checked by the caller. */
export function scrimError(value: unknown): string | null {
  if (typeof value === 'boolean') return null
  if (typeof value === 'string') {
    return (SCRIM_PRESETS as readonly string[]).includes(value) ? null : `must be true, false, ${SCRIM_PRESETS.map((p) => `'${p}'`).join(', ')} or { color?, opacity?, blur? }`
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'must be true, false, a preset or { color?, opacity?, blur? }'
  for (const [k, v] of Object.entries(value)) {
    if (k === 'color') {
      if (typeof v !== 'string') return 'color must be a colour role'
    } else if (k === 'opacity') {
      if (typeof v !== 'number' || v < 0 || v > 1) return 'opacity must be a number from 0 to 1'
    } else if (k === 'blur') {
      if (typeof v !== 'number' || v < 0 || v > MAX_SCRIM_BLUR) return `blur must be px from 0 to ${MAX_SCRIM_BLUR}`
    } else return `has no key "${k}" (color, opacity, blur)`
  }
  return null
}
