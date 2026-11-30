import { appleAdapter } from './adapters/apple'
import { customAdapter } from './adapters/custom'
import { materialAdapter } from './adapters/material'
import { wireframeAdapter } from './adapters/wireframe'
import { listDesignSystems, registerAdapter } from './registry'
import { DESIGN_SYSTEM_IDS } from './systems.ts'

let bootstrapped = false

/** Register built-in adapters. Safe to call more than once. */
export function bootstrapDesignSystems() {
  if (bootstrapped) return
  registerAdapter(materialAdapter)
  registerAdapter(appleAdapter)
  registerAdapter(customAdapter) // default tokens = material; the canvas swaps in the project's tokens.json
  registerAdapter(wireframeAdapter)
  bootstrapped = true
  const registered = listDesignSystems().map((p) => p.id).filter((id) => id !== 'wireframe')
  if (registered.join() !== DESIGN_SYSTEM_IDS.join()) {
    console.warn('[layr] systems.ts is out of sync with registered adapters:', registered)
  }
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
