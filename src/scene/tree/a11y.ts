/**
 * Accessibility checks on a resolved, expanded tree, against the project's design tokens:
 * WCAG AA contrast for text (4.5:1, large text 3:1) and icons (3:1), touch targets
 * (Material 48dp / Apple 44pt, mobile layouts), minimum text sizes, and image alt text.
 *
 * Colours are worked out the way the hi-fi renderer draws them (surfaces, cards, tones,
 * `style` roles, translucent tints mixed over their background).
 */
import { relativeLuminance } from '../../design-system/color.ts'
import type { DesignTokens } from '../../design-system/types.ts'
import type { NodeMap, TreeNode } from './types.ts'

export type A11yAdd = (nodeId: string, rule: string, message: string) => void

type RGB = [number, number, number]

function parse(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = Number.parseInt(m[1]!, 16)
  return [n >> 16, (n >> 8) & 0xff, n & 0xff]
}
const toHex = (c: RGB) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase()

/** `color-mix(in srgb, a pct%, b)`; also how a translucent tint composites over `b`. */
export function mixHex(a: string, pct: number, b: string): string {
  const x = parse(a)
  const y = parse(b)
  if (!x || !y) return b
  const k = pct / 100
  return toHex([x[0] * k + y[0] * (1 - k), x[1] * k + y[1] * (1 - k), x[2] * k + y[2] * (1 - k)])
}

export function contrast(fg: string, bg: string): number {
  const a = relativeLuminance(fg)
  const b = relativeLuminance(bg)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** Colour of a role name (`primaryContainer`, a custom role…), or undefined. */
function role(name: unknown, t: DesignTokens): string | undefined {
  if (typeof name !== 'string') return undefined
  const c = (t.color as unknown as Record<string, unknown>)[name]
  return typeof c === 'string' ? c : t.color.custom?.[name]?.color
}
function onRole(name: string, t: DesignTokens): string | undefined {
  const c = t.color as unknown as Record<string, unknown>
  const on = c[`on${name[0]!.toUpperCase()}${name.slice(1)}`]
  if (typeof on === 'string') return on
  if (t.color.custom?.[name]) return t.color.custom[name]!.on
  return name.startsWith('surface') ? t.color.onSurface : undefined
}

function tone(v: unknown, t: DesignTokens): string | undefined {
  switch (v) {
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
      return typeof v === 'string' ? t.color.custom?.[v]?.color : undefined
  }
}

const SIZE = { sm: 'sm', md: 'md', lg: 'lg' } as const
/** As the renderer's deepTone(): text / icon on a light tint of its own colour. */
const deep = (c: string, t: DesignTokens) => mixHex(c, 65, t.color.onSurface)

export interface A11yOptions {
  tokens: DesignTokens
  /** Touch targets only matter on touch layouts. */
  touch: boolean
  /** Screen background when it isn't the surface. */
  background?: string
}

export function lintA11y(root: string, nodes: NodeMap, resolve: (id: string) => TreeNode, o: A11yOptions, add: A11yAdd): void {
  const t = o.tokens
  const target = t.touchTarget
  const scale = t.typography.scale
  const smallReported = new Set<string>()
  const fmt = (r: number) => `${(Math.floor(r * 100) / 100).toFixed(2)}:1`

  const checkText = (id: string, what: string, fg: string, bg: string, px: number, weight: number) => {
    const large = px >= 24 || (px >= 18.66 && weight >= 700)
    const need = large ? 3 : 4.5
    const r = contrast(fg, bg)
    if (r < need) add(id, 'contrast', `${what} contrast ${fmt(r)} (${fg} on ${bg}) is below WCAG AA ${need}:1${large ? ' for large text' : ''}`)
  }
  const checkIcon = (id: string, what: string, fg: string, bg: string) => {
    const r = contrast(fg, bg)
    if (r < 3) add(id, 'contrast', `${what} contrast ${fmt(r)} (${fg} on ${bg}) is below 3:1 for icons and UI graphics`)
  }
  // Material (48dp) pads a control's touch area up to the minimum on its own, so only controls
  // drawn smaller than 32px fall short; Apple (44pt) doesn't, so the drawn size must reach 44.
  const padded = target >= 48
  const minVisual = padded ? 32 : target
  const checkTarget = (id: string, what: string, h: number, w = h) => {
    if (!o.touch) return
    const min = Math.min(h, w)
    if (min < minVisual) {
      add(id, 'touch-target', padded
        ? `${what} is drawn ${Math.round(min)}px; below 32px it can't be padded to the ${target}dp touch target`
        : `${what} is ${Math.round(min)}px; touch targets need at least ${target}pt`)
    }
  }
  const roleSize = (r: string) => scale[r as keyof typeof scale]

  const walk = (id: string, bg: string, fg: string) => {
    const n = resolve(id)
    if (!n || n.hidden) return
    const p = n as TreeNode & Record<string, unknown>
    const style = (p.style && typeof p.style === 'object' ? p.style : {}) as Record<string, unknown>
    let myBg = bg
    let myFg = fg

    // Surfaces this node paints (as hifi.tsx does), then `style` on top.
    if ((n.component === 'Stack' || n.component === 'Card') && p.surface === 'primary') {
      myBg = t.color.primary
      myFg = t.color.onPrimary
    } else if (n.component === 'Stack' && p.surface === 'muted') myBg = mixHex(t.color.onSurface, 5, t.color.surface)
    else if (n.component === 'Card') {
      myBg = t.card.style === 'elevated' ? t.color.surfaceContainerLow : t.card.style === 'outlined' ? t.color.surface : mixHex(t.color.onSurface, 5, t.color.surface)
    } else if (n.component === 'BottomSheet') myBg = t.color.surfaceContainerLow
    else if (n.component === 'Dialog') myBg = t.color.surfaceContainerHigh
    const sbg = role(style.background, t)
    if (sbg) {
      myBg = sbg
      myFg = onRole(String(style.background), t) ?? myFg
    }
    const sfg = role(style.text, t)
    if (sfg) myFg = sfg
    const disabled = p.state === 'disabled' || p.disabled === true

    switch (n.component) {
      case 'Text': {
        const r = typeof p.role === 'string' ? p.role : 'body'
        const ts = roleSize(r) ?? scale.body
        const c = tone(p.tone, t) ?? (r === 'caption' ? t.color.onSurfaceVariant : myFg)
        if (typeof p.text === 'string' && p.text) checkText(id, `Text (${r})`, c, myBg, ts.size, ts.weight)
        const min = r === 'body' ? 14 : 11
        if (ts.size < min && !smallReported.has(r)) {
          smallReported.add(r)
          add(id, 'small-text', `Text role '${r}' is ${ts.size}px in this design system; keep ${r === 'body' ? 'body text at 14px' : 'any text at 11px'} or more`)
        }
        break
      }
      case 'Link':
        checkText(id, 'Link', t.color.primary, myBg, scale.label.size, scale.label.weight)
        break
      case 'Icon': {
        const c = tone(p.tone, t)
        if (c) checkIcon(id, 'Icon', c, myBg)
        break
      }
      case 'Badge': {
        const c = tone(p.tone, t) ?? t.color.primary
        checkText(id, 'Badge', deep(c, t), mixHex(c, 14, myBg), 12, 600)
        break
      }
      case 'Chip': {
        if (p.kind === 'status') {
          const c = tone(p.tone ?? 'primary', t) ?? t.color.primary
          checkText(id, 'Status chip', deep(c, t), mixHex(c, 14, t.color.surface), 14, 600)
        }
        break
      }
      case 'Button': {
        const v = typeof p.variant === 'string' ? p.variant : 'primary'
        const size = SIZE[(p.size as keyof typeof SIZE) ?? 'md'] ?? 'md'
        const h = size === 'sm' ? 36 : size === 'lg' ? t.button.height + 8 : t.button.height
        if (!disabled) {
          const [fgc, bgc] =
            v === 'secondary' ? [t.color.primary, mixHex(t.color.primary, 12, myBg)]
            : v === 'tertiary' ? [t.color.primary, myBg]
            : v === 'danger' ? [t.color.onError, t.color.error]
            : [t.color.onPrimary, t.color.primary]
          checkText(id, `Button (${v}) label`, fgc, bgc, t.typography.buttonFontSize, Number(t.typography.buttonFontWeight) || 500)
        }
        checkTarget(id, `Button (size ${size})`, h)
        break
      }
      case 'FAB': {
        const size = { sm: 40, md: 56, lg: 96 }[String(p.size ?? 'md')] ?? 56
        checkTarget(id, `FAB (size ${String(p.size ?? 'md')})`, size)
        const surface = p.variant === 'surface'
        checkIcon(id, 'FAB icon', surface ? t.color.primary : t.color.onPrimaryContainer, surface ? t.color.surfaceContainerHigh : t.color.primaryContainer)
        break
      }
      case 'TextField':
      case 'Select': {
        if (typeof p.value === 'string' && p.value) checkText(id, `${n.component} value`, t.color.onSurface, t.color.fieldBackground, t.typography.fieldFontSize, 400)
        if (typeof p.label === 'string' && p.label) checkText(id, `${n.component} label`, myFg, myBg, scale.label.size, scale.label.weight)
        if (t.field.height < target) checkTarget(id, n.component, t.field.height, 999)
        break
      }
      case 'Banner': {
        const c = tone(p.tone ?? 'primary', t) ?? t.color.primary
        checkText(id, 'Banner text', t.color.onSurface, mixHex(c, 12, t.color.surface), scale.label.size, scale.label.weight)
        checkIcon(id, 'Banner icon', deep(c, t), mixHex(c, 12, t.color.surface))
        break
      }
      case 'ListItem':
        if (typeof p.subtitle === 'string' && p.subtitle) checkText(id, 'ListItem subtitle', t.color.onSurfaceVariant, myBg, 13, 400)
        break
      case 'Image':
        if (!p.alt && !p.src) break
        if (!p.alt) add(id, 'missing-alt', 'Image has no alt text (describe it, or what the placeholder stands for)')
        break
      case 'PhotoTile':
        if (p.kind === 'photo' && !p.label) add(id, 'missing-alt', 'Photo tile has no label (its alt text)')
        break
    }

    for (const c of n.children ?? []) if (nodes[c]) walk(c, myBg, myFg)
  }

  walk(root, o.background ?? t.color.surface, t.color.onSurface)
}
