/**
 * The design-system pack a project renders with: its theme's system (custom reads tokens.json)
 * plus the primary override. DOM-free, so the server lints and exports with the same tokens
 * the canvas draws with.
 */
import { appleAdapter } from './adapters/apple.js'
import { adaptCustomTokens } from './adapters/custom.js'
import { materialAdapter } from './adapters/material.js'
import { normalizeHex, onPrimaryFor } from './color.js'
import type { DesignSystemPack } from './types.js'

export function withPrimary(base: DesignSystemPack, primaryOverride: string | null): DesignSystemPack {
  const primary = primaryOverride ? normalizeHex(primaryOverride) : base.tokens.color.primary
  if (normalizeHex(primary) === normalizeHex(base.tokens.color.primary)) {
    return base
  }
  const swatch = base.recommendedPrimaries.find((s) => normalizeHex(s.value) === normalizeHex(primary))
  const onPrimary = onPrimaryFor(primary, swatch?.onPrimary)
  // Packs that tint the image caption with the primary (Material, custom on Material) keep doing so.
  const tintCaption = normalizeHex(base.tokens.color.imageCaption) === normalizeHex(base.tokens.color.primary)
  return {
    ...base,
    tokens: {
      ...base.tokens,
      color: {
        ...base.tokens.color,
        primary,
        onPrimary,
        imageCaption: tintCaption ? primary : base.tokens.color.imageCaption,
      },
    },
  }
}

/**
 * Pack for a project theme. `customTokens` is the project's tokens.json (used when the system is
 * `custom`; an invalid file falls back to the custom defaults rather than throwing).
 */
export function resolvePack(
  theme: { designSystem?: string; primaryColor?: string } | undefined,
  customTokens?: unknown,
): DesignSystemPack {
  const id = theme?.designSystem
  let base: DesignSystemPack
  if (id === 'custom') {
    try {
      base = adaptCustomTokens(customTokens ?? undefined)
    } catch {
      base = adaptCustomTokens(undefined)
    }
  } else if (id === 'apple') base = appleAdapter.adapt()
  else base = materialAdapter.adapt()
  return withPrimary(base, theme?.primaryColor ?? null)
}
