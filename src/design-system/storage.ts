const STORAGE_KEY = 'uiux-design-system'

export function loadDesignSystemId(fallback: string): string {
  return localStorage.getItem(STORAGE_KEY) || fallback
}

export function saveDesignSystemId(id: string) {
  localStorage.setItem(STORAGE_KEY, id)
}
