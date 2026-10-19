import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  ensureGoogleFontLoaded,
  findGoogleFont,
  googleFontCssStack,
  loadMockupFontId,
  saveMockupFontId,
  type MockupFontId,
} from './fonts'
import {
  bootstrapDesignSystems,
  getDesignSystem,
  listDesignSystems,
} from './index'
import { loadDesignSystemId, saveDesignSystemId } from './storage'
import type { DesignSystemPack } from './types'

bootstrapDesignSystems()

interface DesignSystemContextValue {
  pack: DesignSystemPack
  packs: DesignSystemPack[]
  setDesignSystemId: (id: string) => void
  /** Committed font (`pack` = design-system default) */
  fontId: MockupFontId
  setFontId: (id: MockupFontId) => void
  /** Live preview while browsing with arrow keys (null = show committed) */
  previewFontId: MockupFontId | null
  setPreviewFontId: (id: MockupFontId | null) => void
  /** Resolved CSS font-family for mockup screens (preview wins when set) */
  fontFamily: string
}

const DesignSystemContext = createContext<DesignSystemContextValue | null>(null)

function resolveFontFamily(pack: DesignSystemPack, fontId: MockupFontId): string {
  if (fontId !== 'pack') {
    const opt = findGoogleFont(fontId)
    if (opt) {
      ensureGoogleFontLoaded(opt)
      return googleFontCssStack(opt.family)
    }
  }
  if (pack.tokens.googleFontId) {
    const opt = findGoogleFont(pack.tokens.googleFontId)
    if (opt) ensureGoogleFontLoaded(opt)
  }
  return pack.tokens.fontFamily
}

export function DesignSystemProvider({ children }: { children: ReactNode }) {
  const packs = useMemo(() => listDesignSystems(), [])
  const defaultId = packs[0]?.id ?? 'material'
  const [id, setId] = useState(() => {
    const stored = loadDesignSystemId(defaultId)
    return getDesignSystem(stored) ? stored : defaultId
  })
  const [fontId, setFontIdState] = useState<MockupFontId>(() => loadMockupFontId())
  const [previewFontId, setPreviewFontId] = useState<MockupFontId | null>(null)

  const pack = getDesignSystem(id) ?? packs[0]!
  const activeFontId = previewFontId ?? fontId
  const fontFamily = resolveFontFamily(pack, activeFontId)

  useEffect(() => {
    resolveFontFamily(pack, activeFontId)
  }, [pack, activeFontId])

  const setFontId = useCallback((next: MockupFontId) => {
    setFontIdState(next)
    saveMockupFontId(next)
    setPreviewFontId(null)
  }, [])

  const value = useMemo<DesignSystemContextValue>(
    () => ({
      pack,
      packs,
      setDesignSystemId: (next) => {
        if (!getDesignSystem(next)) return
        setId(next)
        saveDesignSystemId(next)
      },
      fontId,
      setFontId,
      previewFontId,
      setPreviewFontId,
      fontFamily,
    }),
    [pack, packs, fontId, setFontId, previewFontId, fontFamily],
  )

  return (
    <DesignSystemContext.Provider value={value}>
      {children}
    </DesignSystemContext.Provider>
  )
}

export function useDesignSystem() {
  const ctx = useContext(DesignSystemContext)
  if (!ctx) {
    throw new Error('useDesignSystem must be used within DesignSystemProvider')
  }
  return ctx
}
