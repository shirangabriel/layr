import { GOOGLE_FONTS, type GoogleFontOption } from './font-list.ts'

export { GOOGLE_FONTS, type GoogleFontOption }

const loaded = new Set<string>()

export function googleFontCssStack(family: string): string {
  return `'${family}', system-ui, sans-serif`
}

export function ensureGoogleFontLoaded(option: GoogleFontOption) {
  if (typeof document === 'undefined') return
  if (loaded.has(option.id)) return
  loaded.add(option.id)

  const href = `https://fonts.googleapis.com/css2?family=${option.googleFamily}:wght@${option.weights ?? '400;700'}&display=swap`
  const existing = document.querySelector(`link[data-google-font="${option.id}"]`)
  if (existing) return

  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = href
  link.dataset.googleFont = option.id
  document.head.appendChild(link)
}

export function findGoogleFont(idOrFamily: string): GoogleFontOption | undefined {
  return GOOGLE_FONTS.find(
    (f) => f.id === idOrFamily || f.family === idOrFamily,
  )
}

/** `pack` = use design-system default font; otherwise a Google font id */
export type MockupFontId = 'pack' | string
