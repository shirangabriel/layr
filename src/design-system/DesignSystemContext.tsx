import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { normalizeHex, onPrimaryFor } from './color'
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
import {
  loadDesignSystemId,
  loadPrimaryColor,
  saveDesignSystemId,
  savePrimaryColor,
} from './storage'
import type { DesignSystemPack } from './types'

bootstrapDesignSystems()

interface DesignSystemContextValue {
  /** Pack with primary override applied */
  pack: DesignSystemPack
  packs: DesignSystemPack[]
  setDesignSystemId: (id: string) => void
  /** Active primary hex (always resolved) */
  primaryColor: string
  /** True when using the pack’s default primary */
  primaryIsDefault: boolean
  setPrimaryColor: (hex: string | null) => void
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

function withPrimary(
  base: DesignSystemPack,
  primaryOverride: string | null,
): DesignSystemPack {
  const primary = primaryOverride
    ? normalizeHex(primaryOverride)
    : base.tokens.color.primary
  if (normalizeHex(primary) === normalizeHex(base.tokens.color.primary)) {
    return base
  }
  const swatch = base.recommendedPrimaries.find(
    (s) => normalizeHex(s.value) === normalizeHex(primary),
  )
  const onPrimary = onPrimaryFor(primary, swatch?.onPrimary)
  const tintCaption = base.adapterId === 'material'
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
 * Wireframe is a fidelity, not a design system: its pack stays registered (it
 * drives legacy v1 elements in wireframe fidelity) but is hidden from the picker.
 */
const WIREFRAME_PACK_ID = 'wireframe'

export function DesignSystemProvider({ children }: { children: ReactNode }) {
  const packs = useMemo(
    () => listDesignSystems().filter((p) => p.id !== WIREFRAME_PACK_ID),
    [],
  )
  const defaultId = packs[0]?.id ?? 'material'
  const [id, setId] = useState(() => {
    const stored = loadDesignSystemId(defaultId)
    return stored !== WIREFRAME_PACK_ID && getDesignSystem(stored) ? stored : defaultId
  })
  const [primaryOverride, setPrimaryOverride] = useState<string | null>(() =>
    loadPrimaryColor(),
  )
  const [fontId, setFontIdState] = useState<MockupFontId>(() => loadMockupFontId())
  const [previewFontId, setPreviewFontId] = useState<MockupFontId | null>(null)

  // Prefer workspace `.layr/state/design-system.json` when present (agent-writable).
  useEffect(() => {
    let cancelled = false
    void fetch('/api/design-system')
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { id?: string | null } | null) => {
        if (cancelled || !body?.id || body.id === WIREFRAME_PACK_ID || !getDesignSystem(body.id)) return
        setId(body.id)
        saveDesignSystemId(body.id)
      })
      .catch(() => {
        /* ignore — localStorage fallback remains */
      })
    return () => {
      cancelled = true
    }
  }, [])

  const basePack = getDesignSystem(id) ?? packs[0]!
  const pack = useMemo(
    () => withPrimary(basePack, primaryOverride),
    [basePack, primaryOverride],
  )
  const primaryColor = pack.tokens.color.primary
  const primaryIsDefault =
    normalizeHex(primaryColor) === normalizeHex(basePack.tokens.color.primary)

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

  const setPrimaryColor = useCallback(
    (hex: string | null) => {
      if (!hex) {
        setPrimaryOverride(null)
        savePrimaryColor(null)
        return
      }
      const next = normalizeHex(hex)
      const defaultPrimary = normalizeHex(basePack.tokens.color.primary)
      if (next === defaultPrimary) {
        setPrimaryOverride(null)
        savePrimaryColor(null)
        return
      }
      setPrimaryOverride(next)
      savePrimaryColor(next)
    },
    [basePack],
  )

  const value = useMemo<DesignSystemContextValue>(
    () => ({
      pack,
      packs,
      setDesignSystemId: (next) => {
        if (next === WIREFRAME_PACK_ID || !getDesignSystem(next)) return
        setId(next)
        saveDesignSystemId(next)
        void fetch('/api/design-system', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: next }),
        }).catch(() => {
          /* localStorage already updated */
        })
      },
      primaryColor,
      primaryIsDefault,
      setPrimaryColor,
      fontId,
      setFontId,
      previewFontId,
      setPreviewFontId,
      fontFamily,
    }),
    [
      pack,
      packs,
      primaryColor,
      primaryIsDefault,
      setPrimaryColor,
      fontId,
      setFontId,
      previewFontId,
      fontFamily,
    ],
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

/**
 * Force a pack for a subtree (e.g. the sketch pack in wireframe fidelity) while
 * keeping the rest of the context (pickers keep showing the chosen system).
 */
export function PackOverride({
  pack,
  fontFamily,
  children,
}: {
  pack: DesignSystemPack
  fontFamily: string
  children: ReactNode
}) {
  const parent = useDesignSystem()
  const value = useMemo(() => ({ ...parent, pack, fontFamily }), [parent, pack, fontFamily])
  return <DesignSystemContext.Provider value={value}>{children}</DesignSystemContext.Provider>
}
