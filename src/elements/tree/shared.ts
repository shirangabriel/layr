/** Layout + typography helpers shared by the hi-fi and sketch tree renderers. */
import type { CSSProperties, ReactNode } from 'react'
import type { DesignTokens } from '../../design-system/types'
import {
  SPACE,
  type Align,
  type Justify,
  type NodeLayout,
  type Padding,
  type SpaceToken,
  type TextRole,
  type Tone,
} from '../../scene/tree/types'

export type ParentKind = 'column' | 'row' | 'grid' | 'overlay'
export interface Ctx {
  /** Wireframe fidelity: rough-sketch renderer. */
  sketch: boolean
  t: DesignTokens
  font: string
  wire: boolean
  gridColumns: number
  /** Full-length view: the screen grows to fit its content, so scroll regions expand instead. */
  fullLength?: boolean
  /** Home-indicator height under a BottomSheet: the sheet runs to the frame edge and pads its content clear. */
  sheetInsetBottom?: number
}

/** Vertical padding of a `padding` prop, in px. */
export const paddingY = (v: unknown, fallback: SpaceToken = 'none') => space(Array.isArray(v) ? v[0] : v, fallback)

export const space = (v: unknown, fallback: SpaceToken = 'none') =>
  SPACE[(typeof v === 'string' && v in SPACE ? v : fallback) as SpaceToken]

export function padding(v: unknown, fallback: SpaceToken = 'none'): string {
  if (Array.isArray(v)) return `${space(v[0])}px ${space(v[1])}px`
  return `${space(v as Padding, fallback)}px`
}

/** Multiline fields preserve explicit breaks and wrap even unbroken strings. */
export function fieldTextFlow(multiline: boolean): CSSProperties {
  if (multiline) return { minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }
  return { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
}

export const ALIGN: Record<Align, CSSProperties['alignItems']> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
}
/**
 * `safe` alignment: when content doesn't fit (landscape, small devices) it
 * starts at the top instead of overflowing past it, where nothing can scroll to.
 */
export const JUSTIFY: Record<Justify, CSSProperties['justifyContent']> = {
  start: 'flex-start',
  center: 'safe center',
  end: 'safe flex-end',
  between: 'space-between',
}

export function toneColor(tone: unknown, t: DesignTokens): string | undefined {
  switch (tone as Tone) {
    case 'muted':
      return t.color.onSurfaceVariant
    case 'primary':
      return t.color.primary
    case 'danger':
      return t.color.error
    case 'success':
      return t.color.success
    case 'warning':
      return t.color.warning
    default:
      // A custom role from tokens.json (custom design system); otherwise inherit.
      return typeof tone === 'string' ? t.color.custom?.[tone]?.color : undefined
  }
}

/** A colour role of the pack (`primaryContainer`, …) or a custom role; undefined when unknown. */
export function roleColor(role: unknown, t: DesignTokens): string | undefined {
  if (typeof role !== 'string') return undefined
  const builtIn = (t.color as unknown as Record<string, unknown>)[role]
  if (typeof builtIn === 'string') return builtIn
  return t.color.custom?.[role]?.color
}

/** Text colour that pairs with a background role: its `on…` role, or a custom role's `on`. */
function onRole(role: string, t: DesignTokens): string | undefined {
  const c = t.color as unknown as Record<string, unknown>
  const on = `on${role[0]!.toUpperCase()}${role.slice(1)}`
  if (typeof c[on] === 'string') return c[on] as string
  if (t.color.custom?.[role]) return t.color.custom[role]!.on
  if (role.startsWith('surface')) return t.color.onSurface
  return undefined
}

/** CSS for a node's `style` (hi-fi only; wireframes stay neutral). */
export function nodeStyle(style: unknown, ctx: Ctx): CSSProperties {
  if (ctx.sketch || !style || typeof style !== 'object') return {}
  const s = style as Record<string, unknown>
  const t = ctx.t
  const out: CSSProperties = {}
  const bg = roleColor(s.background, t)
  if (bg) out.background = bg
  const text = roleColor(s.text, t) ?? (bg && typeof s.background === 'string' ? onRole(s.background, t) : undefined)
  if (text) out.color = text
  const border = roleColor(s.border, t)
  if (border) out.border = `1px solid ${border}`
  if (typeof s.radius === 'string') {
    const r = s.radius
    out.borderRadius = r === 'none' ? 0 : r === 'full' ? 999 : (t.radius as Record<string, number>)[r]
  }
  if (typeof s.elevation === 'number' && s.elevation >= 0 && s.elevation <= 3) {
    out.boxShadow = t.elevation[Math.round(s.elevation) as 0 | 1 | 2 | 3]
  }
  return out
}

/** Generic look for a component's `state` prop (fields draw focus / error themselves). */
export function interactionStyle(n: { component: string; state?: unknown }, ctx: Ctx, fieldLike: boolean): CSSProperties {
  const st = n.state
  if (st === 'disabled') return { opacity: 0.38 }
  if (st === 'pressed') {
    return { boxShadow: `inset 0 0 0 999px ${ctx.sketch ? 'rgba(43,42,39,0.08)' : `color-mix(in srgb, ${ctx.t.color.onSurface} 12%, transparent)`}` }
  }
  if ((st === 'focused' || st === 'error') && !fieldLike) {
    const c = st === 'error' ? ctx.t.color.error : ctx.t.color.primary
    return { outline: `2px ${ctx.sketch ? 'dashed' : 'solid'} ${ctx.sketch ? '#2B2A27' : c}`, outlineOffset: 2 }
  }
  return {}
}

/** Text / icon colour on a light tint of `c` (badges, status chips, banners): `c` deepened toward onSurface. */
export const deepTone = (c: string, t: DesignTokens) => `color-mix(in srgb, ${c} 65%, ${t.color.onSurface})`

export const TEXT_ROLE: Record<TextRole, { size: number; weight: number; lh: number }> = {
  display: { size: 34, weight: 700, lh: 1.15 },
  title: { size: 28, weight: 700, lh: 1.2 },
  headline: { size: 20, weight: 600, lh: 1.3 },
  body: { size: 16, weight: 400, lh: 1.45 },
  label: { size: 14, weight: 500, lh: 1.35 },
  caption: { size: 12, weight: 400, lh: 1.35 },
}

/** Text style for a role: the design system's own type scale when it has one. */
export function textStyle(role: TextRole, ctx: Ctx): CSSProperties {
  const own = ctx.sketch ? undefined : ctx.t.typography.scale[role]
  if (own) {
    return {
      fontFamily: ctx.font,
      fontSize: own.size,
      fontWeight: own.weight,
      lineHeight: `${own.lineHeight}px`,
      letterSpacing: own.letterSpacing,
    }
  }
  const r = TEXT_ROLE[role] ?? TEXT_ROLE.body
  return {
    fontFamily: ctx.font,
    fontSize: role === 'body' ? ctx.t.typography.labelFontSize : r.size,
    fontWeight: r.weight,
    lineHeight: r.lh,
  }
}

export const ICON_SIZE = { sm: 16, md: 24, lg: 32 } as const
export const iconSize = (v: unknown) => (typeof v === 'number' ? v : ICON_SIZE[(v as keyof typeof ICON_SIZE) ?? 'md'] ?? 24)

export function placement(layout: NodeLayout | undefined, parent: ParentKind, ctx: Ctx): CSSProperties {
  const s: CSSProperties = {}
  if (!layout) return s
  if (layout.grow) {
    // Rows share width (children may shrink and wrap). Columns only hand out spare
    // height: a growing node never shrinks below its content, so when a screen runs
    // out of room the screen scrolls instead of squashing or hiding content.
    Object.assign(s, parent === 'row' ? { flex: '1 1 0', minWidth: 0 } : { flex: '1 0 auto' })
  }
  if (layout.align) s.alignSelf = ALIGN[layout.align]
  if (layout.maxWidth) Object.assign(s, { width: '100%', maxWidth: layout.maxWidth, marginInline: 'auto' })
  if (parent === 'grid') s.gridColumn = `span ${Math.max(1, Math.min(layout.span ?? 1, ctx.gridColumns))}`
  if (parent === 'overlay' && layout.position) Object.assign(s, { position: 'absolute', ...layout.position })
  return s
}

/**
 * Scroll behaviour for a Stack: only an explicit `scroll` makes its own scroll region.
 * In the full-length view it doesn't scroll: it still takes the remaining height (so bars after
 * it stay at the bottom of a short screen) and grows with its content when that is longer.
 */
export function stackScroll(scroll: unknown, ctx: Ctx): CSSProperties {
  if (scroll && ctx.fullLength) return { flex: '1 0 auto' }
  return scroll ? { overflow: 'auto', scrollbarWidth: 'none', flex: '1 1 0', minHeight: 160 } : {}
}

export type Frame = (content: ReactNode, style?: CSSProperties, extraClass?: string) => ReactNode
/** Render children for a container; `divider` (if given) is inserted between them. */
export type Kids = (kind: ParentKind, divider?: (key: string) => ReactNode) => ReactNode[]
