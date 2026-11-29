import type { ThemePatch } from '../projects/useProjects'

/** Browser-only keys from before themes were saved per project. */
const LEGACY_KEYS = {
  designSystem: 'layr-design-system',
  primaryColor: 'layr-primary-color',
  font: 'layr-mockup-font',
} as const

/**
 * One-time migration: the theme this browser used to keep in localStorage,
 * as a patch for the project (then the keys are removed). Null when none.
 */
export function takeLegacyTheme(): ThemePatch | null {
  const patch: ThemePatch = {}
  const ds = localStorage.getItem(LEGACY_KEYS.designSystem)
  if (ds && ds !== 'wireframe') patch.designSystem = ds
  const primary = localStorage.getItem(LEGACY_KEYS.primaryColor)
  if (primary && /^#[0-9a-fA-F]{6}$/.test(primary)) patch.primaryColor = primary.toUpperCase()
  const font = localStorage.getItem(LEGACY_KEYS.font)
  if (font && font !== 'pack') patch.font = font
  for (const key of Object.values(LEGACY_KEYS)) localStorage.removeItem(key)
  return Object.keys(patch).length ? patch : null
}
