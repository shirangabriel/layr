import { useEffect, useState } from 'react'
import { Canvas } from './canvas/Canvas'
import { CommandBubble } from './CommandBubble'
import { DesignSystemBar } from './DesignSystemBar'
import {
  DesignSystemProvider,
  useDesignSystem,
} from './design-system/DesignSystemContext'
import { findGoogleFont } from './design-system/fonts'
import { SettingsMenu } from './SettingsMenu'
import { useScene } from './scene/useScene'
import type { Selection } from './scene/types'
import { syncSelection } from './selectionSync'
import {
  applyTheme,
  loadThemeMode,
  saveThemeMode,
  type ThemeMode,
} from './theme'

function selectionLabel(selection: Selection): string {
  if (!selection) return 'Nothing selected'
  if (selection.kind === 'screen') return `screen · ${selection.screenId}`
  return `element · ${selection.screenId} / ${selection.elementId}`
}

function AppShell() {
  const { scene, loading, error, mutate } = useScene()
  const {
    pack,
    packs,
    setDesignSystemId,
    fontId,
    setFontId,
    previewFontId,
    setPreviewFontId,
  } = useDesignSystem()
  const [selection, setSelection] = useState<Selection>(null)
  const [scale, setScale] = useState(1)
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode())

  const packFontLabel =
    findGoogleFont(pack.tokens.googleFontId ?? '')?.family ??
    pack.tokens.fontFamily.split(',')[0]?.replace(/'/g, '').trim() ??
    'Default'

  useEffect(() => {
    applyTheme(themeMode)
    saveThemeMode(themeMode)
  }, [themeMode])

  useEffect(() => {
    if (themeMode !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => applyTheme('system')
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [themeMode])

  return (
    <div className="app">
      <DesignSystemBar
        designSystem={pack}
        designSystems={packs}
        onDesignSystemChange={setDesignSystemId}
        fontId={fontId}
        previewFontId={previewFontId}
        onFontCommit={setFontId}
        onFontPreview={setPreviewFontId}
        packDefaultFontLabel={packFontLabel}
      />
      <SettingsMenu themeMode={themeMode} onThemeChange={setThemeMode} />

      {error && <div className="scene-error">{error}</div>}

      <Canvas
        scene={loading ? { version: 1, screens: [] } : scene}
        selection={selection}
        onSelect={(next) => {
          setSelection(next)
          syncSelection(next)
        }}
        scale={scale}
        onScaleChange={setScale}
        mutate={mutate}
      />

      <CommandBubble selection={selection} />

      <footer className="chrome-bottom">
        <div className="chrome-zoom">
          <button
            type="button"
            className="chrome-btn"
            onClick={() => setScale((s) => Math.max(0.25, +(s - 0.1).toFixed(2)))}
          >
            −
          </button>
          <span>{Math.round(scale * 100)}%</span>
          <button
            type="button"
            className="chrome-btn"
            onClick={() => setScale((s) => Math.min(3, +(s + 0.1).toFixed(2)))}
          >
            +
          </button>
        </div>
        <div className="chrome-selection" title="Point at this when telling the agent what to change">
          {selectionLabel(selection)}
        </div>
      </footer>
    </div>
  )
}

export default function App() {
  return (
    <DesignSystemProvider>
      <AppShell />
    </DesignSystemProvider>
  )
}
