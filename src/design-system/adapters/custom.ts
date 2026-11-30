import { onPrimaryFor } from '../color'
import { googleFontCssStack } from '../fonts'
import { GOOGLE_FONTS } from '../font-list'
import { parseCustomTokens, type ColorKey, type CustomTokens } from '../custom-tokens'
import type { DesignSystemAdapter, DesignSystemPack, DesignTokens, TypeRole } from '../types'
import { appleAdapter } from './apple'
import { materialAdapter } from './material'

/** Fill colours whose "on" pair is derived for contrast when only the fill is given. */
const ON_PAIRS: [ColorKey, ColorKey][] = [
  ['primary', 'onPrimary'],
  ['secondary', 'onSecondary'],
  ['tertiary', 'onTertiary'],
  ['primaryContainer', 'onPrimaryContainer'],
  ['secondaryContainer', 'onSecondaryContainer'],
  ['surface', 'onSurface'],
  ['error', 'onError'],
  ['errorContainer', 'onErrorContainer'],
  ['success', 'onSuccess'],
  ['warning', 'onWarning'],
]

/** Deep-merge a tokens file onto the base pack (material unless `extends: apple`). */
export function adaptCustomTokens(source?: unknown): DesignSystemPack {
  const t: CustomTokens = source == null ? {} : parseCustomTokens(source)
  const base = (t.extends === 'apple' ? appleAdapter : materialAdapter).adapt()
  const b = base.tokens

  const { custom, ...given } = t.color ?? {}
  const color: DesignTokens['color'] = { ...b.color, ...given }
  for (const [fill, on] of ON_PAIRS) {
    if (given[fill] && !given[on]) color[on] = onPrimaryFor(given[fill])
  }
  // Material tints the image caption with the primary.
  if (given.primary && !given.imageCaption && base.adapterId === 'material') color.imageCaption = given.primary
  if (custom) {
    color.custom = Object.fromEntries(
      Object.entries(custom).map(([k, v]) => [k, { color: v.color, on: v.on ?? onPrimaryFor(v.color) }]),
    )
  }

  const scale = { ...b.typography.scale }
  for (const [role, style] of Object.entries(t.type ?? {}) as [TypeRole, object][]) {
    scale[role] = { ...scale[role], ...style }
  }

  const c = t.components
  const font = t.font ? GOOGLE_FONTS.find((f) => f.id === t.font) : undefined
  const tokens: DesignTokens = {
    ...b,
    fontFamily: font ? googleFontCssStack(font.family) : b.fontFamily,
    googleFontId: font ? font.id : b.googleFontId,
    color,
    radius: { ...b.radius, ...t.radius },
    elevation: { ...b.elevation, ...t.elevation },
    typography: { ...b.typography, scale },
    button: { ...b.button, height: c?.buttonHeight ?? b.button.height },
    field: {
      ...b.field,
      height: c?.fieldHeight ?? b.field.height,
      style: c?.field ?? b.field.style,
      borderWidth: c?.field ? (c.field === 'outlined' ? 1 : 0) : b.field.borderWidth,
    },
    card: { style: c?.card ?? b.card.style },
  }
  return {
    id: 'custom',
    name: t.name ?? 'Custom',
    adapterId: 'custom',
    tokens,
    recommendedPrimaries: base.recommendedPrimaries,
  }
}

export const customAdapter: DesignSystemAdapter = {
  id: 'custom',
  name: 'Custom',
  adapt: adaptCustomTokens,
}
