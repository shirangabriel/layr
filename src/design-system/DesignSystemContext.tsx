import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { adaptCustomTokens } from './adapters/custom'
import { normalizeHex, onPrimaryFor } from './color'
import {
  ensureGoogleFontLoaded,
  findGoogleFont,
  googleFontCssStack,
  type MockupFontId,
} from './fonts'
import {
  bootstrapDesignSystems,
  getDesignSystem,
  listDesignSystems,
} from './index'
import type { DesignSystemPack } from './types'
import type { ProjectTheme } from '../projects/types'
import type { ThemePatch } from '../projects/useProjects'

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

/** The project's `tokens.json` as a pack; reloads when projects change (agents edit it over the API). */
function useCustomPack(projectId: string | undefined): DesignSystemPack | null {
  const [pack, setPack] = useState<DesignSystemPack | null>(null)
  useEffect(() => {
    if (!projectId) return
    let live = true
    const load = () => {
      fetch(`/api/projects/tokens?projectId=${encodeURIComponent(projectId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((body: { tokens: unknown } | null) => {
          if (live && body) setPack(adaptCustomTokens(body.tokens))
        })
        .catch(() => {})
    }
    load()
    const hot = import.meta.hot
    hot?.on('projects:update', load)
    return () => {
      live = false
      hot?.off('projects:update', load)
    }
  }, [projectId])
  return pack
}

/**
 * Wireframe is a fidelity, not a design system: its pack stays registered (it
 * drives legacy v1 elements in wireframe fidelity) but is hidden from the picker.
 */
const WIREFRAME_PACK_ID = 'wireframe'

/**
 * The hi-fi look comes from the active project's theme (`project.json`), so
 * agents can set it and every browser shows the same thing. Changes go back
 * through `onThemeChange`; only the font preview (arrow-key browsing) is local.
 */
export function DesignSystemProvider({
  projectId,
  theme,
  onThemeChange,
  children,
}: {
  projectId?: string
  theme: ProjectTheme | undefined
  onThemeChange: (patch: ThemePatch) => void
  children: ReactNode
}) {
  const customPack = useCustomPack(projectId)
  const packs = useMemo(
    () =>
      listDesignSystems()
        .filter((p) => p.id !== WIREFRAME_PACK_ID)
        .map((p) => (p.id === 'custom' && customPack ? customPack : p)),
    [customPack],
  )
  const defaultId = packs[0]?.id ?? 'material'
  const id =
    theme?.designSystem && theme.designSystem !== WIREFRAME_PACK_ID && getDesignSystem(theme.designSystem)
      ? theme.designSystem
      : defaultId
  const primaryOverride = theme?.primaryColor ?? null
  const fontId: MockupFontId = theme?.font ?? 'pack'
  const [previewFontId, setPreviewFontId] = useState<MockupFontId | null>(null)

  const basePack = packs.find((p) => p.id === id) ?? packs[0]!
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

  const setFontId = useCallback(
    (next: MockupFontId) => {
      setPreviewFontId(null)
      onThemeChange({ font: next === 'pack' ? null : next })
    },
    [onThemeChange],
  )

  const setPrimaryColor = useCallback(
    (hex: string | null) => {
      const next = hex ? normalizeHex(hex) : null
      const isDefault = !next || next === normalizeHex(basePack.tokens.color.primary)
      onThemeChange({ primaryColor: isDefault ? null : next })
    },
    [basePack, onThemeChange],
  )

  const setDesignSystemId = useCallback(
    (next: string) => {
      if (next === WIREFRAME_PACK_ID || !getDesignSystem(next)) return
      onThemeChange({ designSystem: next })
    },
    [onThemeChange],
  )

  const value = useMemo<DesignSystemContextValue>(
    () => ({
      pack,
      packs,
      setDesignSystemId,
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
      setDesignSystemId,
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
