/** Curated Google Fonts available for mockup typography. */
export interface GoogleFontOption {
  id: string
  /** CSS font-family name */
  family: string
  /** Google Fonts API family param (spaces as +) */
  googleFamily: string
  weights?: string
}

export const GOOGLE_FONTS: GoogleFontOption[] = [
  {
    id: 'roboto',
    family: 'Roboto',
    googleFamily: 'Roboto',
    weights: '400;500;700',
  },
  {
    id: 'inter',
    family: 'Inter',
    googleFamily: 'Inter',
    weights: '400;500;600;700',
  },
  {
    id: 'open-sans',
    family: 'Open Sans',
    googleFamily: 'Open+Sans',
    weights: '400;600;700',
  },
  {
    id: 'lato',
    family: 'Lato',
    googleFamily: 'Lato',
    weights: '400;700',
  },
  {
    id: 'montserrat',
    family: 'Montserrat',
    googleFamily: 'Montserrat',
    weights: '400;500;600;700',
  },
  {
    id: 'poppins',
    family: 'Poppins',
    googleFamily: 'Poppins',
    weights: '400;500;600;700',
  },
  {
    id: 'nunito',
    family: 'Nunito',
    googleFamily: 'Nunito',
    weights: '400;600;700',
  },
  {
    id: 'source-sans-3',
    family: 'Source Sans 3',
    googleFamily: 'Source+Sans+3',
    weights: '400;600;700',
  },
  {
    id: 'dm-sans',
    family: 'DM Sans',
    googleFamily: 'DM+Sans',
    weights: '400;500;700',
  },
  {
    id: 'plus-jakarta-sans',
    family: 'Plus Jakarta Sans',
    googleFamily: 'Plus+Jakarta+Sans',
    weights: '400;500;600;700',
  },
  {
    id: 'manrope',
    family: 'Manrope',
    googleFamily: 'Manrope',
    weights: '400;500;600;700',
  },
  {
    id: 'work-sans',
    family: 'Work Sans',
    googleFamily: 'Work+Sans',
    weights: '400;500;600;700',
  },
]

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

const FONT_STORAGE_KEY = 'layr-mockup-font'

/** `pack` = use design-system default font; otherwise a Google font id */
export type MockupFontId = 'pack' | string

export function loadMockupFontId(): MockupFontId {
  return localStorage.getItem(FONT_STORAGE_KEY) || 'pack'
}

export function saveMockupFontId(id: MockupFontId) {
  localStorage.setItem(FONT_STORAGE_KEY, id)
}
