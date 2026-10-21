import { useEffect, useState } from 'react'
import { Canvas } from './canvas/Canvas'
import { useAgentProtocol } from './agent-protocol/useAgentProtocol'
import { CommandBubble } from './CommandBubble'
import { ControllerChip } from './ControllerChip'
import { DesignSystemBar } from './DesignSystemBar'
import {
  DesignSystemProvider,
  useDesignSystem,
} from './design-system/DesignSystemContext'
import { findGoogleFont } from './design-system/fonts'
import { ProjectsSidebar } from './ProjectsSidebar'
import { useProjects } from './projects/useProjects'
import { SettingsMenu } from './SettingsMenu'
import {
  applyDeviceToAllScreens,
  sceneDeviceId,
  sceneHasMixedDevices,
} from './scene/device-actions'
import { DEFAULT_DEVICE_ID } from './scene/devices'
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
  const {
    projects,
    activeId,
    recentProjects,
    createProject,
    switchProject,
    renameProject,
    duplicateProject,
    deleteProject,
  } = useProjects()
  const { scene, loading, error, mutate, replaceScene } = useScene(activeId)
  const {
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
  } = useDesignSystem()
  const [selection, setSelection] = useState<Selection>(null)
  const [scale, setScale] = useState(1)
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode())
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    const v = localStorage.getItem('layr-sidebar-open')
    return v === null ? true : v === 'true'
  })
  const [dsBarOpen, setDsBarOpen] = useState(() => {
    const v = localStorage.getItem('layr-ds-bar-open')
    return v === null ? true : v === 'true'
  })
  const [freshProject, setFreshProject] = useState(false)
  const [commandFocusToken, setCommandFocusToken] = useState(0)
  const {
    controller,
    latestCommand,
    releaseController,
  } = useAgentProtocol()

  useEffect(() => {
    localStorage.setItem('layr-sidebar-open', String(sidebarOpen))
  }, [sidebarOpen])

  useEffect(() => {
    localStorage.setItem('layr-ds-bar-open', String(dsBarOpen))
  }, [dsBarOpen])

  const isEmptyCanvas = !loading && scene.screens.length === 0
  const spotlightCommand = freshProject || isEmptyCanvas

  const packFontLabel =
    findGoogleFont(pack.tokens.googleFontId ?? '')?.family ??
    pack.tokens.fontFamily.split(',')[0]?.replace(/'/g, '').trim() ??
    'Default'

  const globalDeviceId = sceneDeviceId(scene, DEFAULT_DEVICE_ID)
  const deviceMixed = sceneHasMixedDevices(scene)

  const onGlobalDeviceChange = async (deviceId: string) => {
    const mutations = applyDeviceToAllScreens(scene, deviceId)
    if (mutations.length > 0) await mutate(mutations)
  }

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

  useEffect(() => {
    setSelection(null)
    syncSelection(null)
  }, [activeId])

  useEffect(() => {
    if (!isEmptyCanvas) setFreshProject(false)
  }, [isEmptyCanvas])

  const onSelectProject = async (projectId: string) => {
    if (projectId === activeId) return
    const data = await switchProject(projectId)
    replaceScene(data.scene, data.revision)
    setSelection(null)
    syncSelection(null)
    setFreshProject(data.scene.screens.length === 0)
    if (data.scene.screens.length === 0) {
      setCommandFocusToken((n) => n + 1)
    }
  }

  const onNewProject = async () => {
    await createProject('Untitled')
    setSelection(null)
    syncSelection(null)
    setFreshProject(true)
    setCommandFocusToken((n) => n + 1)
  }

  const onDuplicateProject = async (projectId: string) => {
    const data = await duplicateProject(projectId)
    replaceScene(data.scene, data.revision)
    setSelection(null)
    syncSelection(null)
    setFreshProject(data.scene.screens.length === 0)
    if (data.scene.screens.length === 0) {
      setCommandFocusToken((n) => n + 1)
    }
  }

  const onDeleteProject = async (projectId: string) => {
    const data = await deleteProject(projectId)
    replaceScene(data.scene, data.revision)
    setSelection(null)
    syncSelection(null)
    setFreshProject(data.scene.screens.length === 0)
  }

  return (
    <div
      className={`app ${sidebarOpen ? 'sidebar-open' : 'sidebar-closed'} ${spotlightCommand ? 'is-fresh' : ''}`}
    >
      <ProjectsSidebar
        open={sidebarOpen}
        projects={projects}
        recentProjects={recentProjects}
        activeId={activeId}
        onSelect={(id) => {
          void onSelectProject(id)
        }}
        onNewProject={() => {
          void onNewProject()
        }}
        onRename={(id, name) => {
          void renameProject(id, name)
        }}
        onDuplicate={(id) => {
          void onDuplicateProject(id)
        }}
        onDelete={(id) => {
          void onDeleteProject(id)
        }}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="app-main">
        {!sidebarOpen && (
          <button
            type="button"
            className="projects-open"
            onClick={() => setSidebarOpen(true)}
            title="Open projects"
            aria-label="Open projects panel"
          >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
              <path
                fill="currentColor"
                d="M2 3.5A1.5 1.5 0 0 1 3.5 2h2.878a1.5 1.5 0 0 1 1.06.44l.622.62a.5.5 0 0 0 .353.147H12.5A1.5 1.5 0 0 1 14 4.5v8A1.5 1.5 0 0 1 12.5 14h-9A1.5 1.5 0 0 1 2 12.5v-9z"
              />
            </svg>
          </button>
        )}
        {!spotlightCommand && (
          <>
            <DesignSystemBar
              open={dsBarOpen}
              onOpenChange={setDsBarOpen}
              designSystem={pack}
              designSystems={packs}
              onDesignSystemChange={setDesignSystemId}
              primaryColor={primaryColor}
              primaryIsDefault={primaryIsDefault}
              recommendedPrimaries={pack.recommendedPrimaries}
              onPrimaryChange={setPrimaryColor}
              deviceId={globalDeviceId}
              deviceMixed={deviceMixed}
              onDeviceChange={(id) => {
                void onGlobalDeviceChange(id)
              }}
              fontId={fontId}
              previewFontId={previewFontId}
              onFontCommit={setFontId}
              onFontPreview={setPreviewFontId}
              packDefaultFontLabel={packFontLabel}
            />
            <SettingsMenu themeMode={themeMode} onThemeChange={setThemeMode} />
          </>
        )}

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
          onScreenInserted={(screenId) => {
            const next = { kind: 'screen' as const, screenId }
            setSelection(next)
            syncSelection(next)
            setCommandFocusToken((n) => n + 1)
          }}
        />

        <CommandBubble
          selection={selection}
          spotlight={spotlightCommand}
          focusToken={commandFocusToken}
          emptyScreenSelected={
            !!selection &&
            selection.kind === 'screen' &&
            (scene.screens.find((s) => s.id === selection.screenId)?.elements
              .length ?? 1) === 0
          }
        />

        {!spotlightCommand && (
          <footer className="chrome-bottom">
            <div className="chrome-zoom">
              <button
                type="button"
                className="chrome-btn"
                onClick={() =>
                  setScale((s) => Math.max(0.25, +(s - 0.1).toFixed(2)))
                }
              >
                −
              </button>
              <span>{Math.round(scale * 100)}%</span>
              <button
                type="button"
                className="chrome-btn"
                onClick={() =>
                  setScale((s) => Math.min(3, +(s + 0.1).toFixed(2)))
                }
              >
                +
              </button>
            </div>
            <ControllerChip
              controller={controller}
              latestCommand={latestCommand}
              onRelease={() => {
                void releaseController().catch(() => {})
              }}
            />
            <div
              className="chrome-selection"
              title="Point at this when telling the agent what to change"
            >
              {selectionLabel(selection)}
            </div>
          </footer>
        )}
      </div>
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
