import { appleAdapter } from './adapters/apple'
import { materialAdapter } from './adapters/material'
import { wireframeAdapter } from './adapters/wireframe'
import { registerAdapter } from './registry'

let bootstrapped = false

/** Register built-in adapters. Safe to call more than once. */
export function bootstrapDesignSystems() {
  if (bootstrapped) return
  registerAdapter(materialAdapter)
  registerAdapter(appleAdapter)
  registerAdapter(wireframeAdapter)
  bootstrapped = true
}

export {
  getAdapter,
  getDesignSystem,
  listAdapters,
  listDesignSystems,
  registerAdapter,
  registerPack,
} from './registry'
export type {
  DesignSystemAdapter,
  DesignSystemPack,
  DesignTokens,
  PrimarySwatch,
} from './types'
export {
  GOOGLE_FONTS,
  ensureGoogleFontLoaded,
  findGoogleFont,
} from './fonts'
