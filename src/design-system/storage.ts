const STORAGE_KEY = 'layr-design-system'
const PRIMARY_KEY = 'layr-primary-color'

export function loadDesignSystemId(fallback: string): string {
  return localStorage.getItem(STORAGE_KEY) || fallback
}

export function saveDesignSystemId(id: string) {
  localStorage.setItem(STORAGE_KEY, id)
}

/** Stored hex primary, or null to use the pack default. */
export function loadPrimaryColor(): string | null {
  const v = localStorage.getItem(PRIMARY_KEY)
  return v && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null
}

export function savePrimaryColor(hex: string | null) {
  if (!hex) localStorage.removeItem(PRIMARY_KEY)
  else localStorage.setItem(PRIMARY_KEY, hex.toUpperCase())
}
