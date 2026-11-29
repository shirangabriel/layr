import { useEffect, useState } from 'react'
import { Canvas } from './canvas/Canvas'
import { useAgentProtocol } from './agent-protocol/useAgentProtocol'
import { ControllerChip } from './ControllerChip'
import { DesignSystemBar } from './DesignSystemBar'
import {
  DesignSystemProvider,
  useDesignSystem,
} from './design-system/DesignSystemContext'
import { findGoogleFont } from './design-system/fonts'
import { NewProjectModal } from './NewProjectModal'
import { PagesBar } from './PagesBar'
import { ProjectsSidebar } from './ProjectsSidebar'
import { useProjects } from './projects/useProjects'
import type { TargetPlatform } from './projects/types'
import { SettingsMenu } from './SettingsMenu'
import {
  applyDeviceToAllScreens,
  sceneDeviceId,
  sceneHasMixedDevices,
} from './scene/device-actions'
import { defaultDeviceId } from './scene/devices'
import { useScene } from './scene/useScene'
import { EMPTY_SCENE, type Selection } from './scene/types'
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
    activeProject,
    recentProjects,
    createProject,
    setActivePlatform,
    setFidelity,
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
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const { controller, releaseController } = useAgentProtocol()

  const platforms = activeProject?.platforms ?? ['mobile']
  const activePlatform = activeProject?.activePlatform ?? 'mobile'
  const fidelity = activeProject?.fidelity === 'wireframe' ? 'wireframe' : 'hifi'
  // "All" pages view is a per-project canvas view preference (not scene data).
  const allPagesKey = `layr-all-pages:${activeId}`
  const [allPagesByKey, setAllPagesByKey] = useState<Record<string, boolean>>({})
  const allPages =
    (allPagesByKey[allPagesKey] ?? localStorage.getItem(allPagesKey) === 'true') && scene.pages.length > 1
  const setAllPages = (on: boolean) => {
    localStorage.setItem(allPagesKey, String(on))
    setAllPagesByKey((m) => ({ ...m, [allPagesKey]: on }))
  }

  useEffect(() => {
    localStorage.setItem('layr-sidebar-open', String(sidebarOpen))
  }, [sidebarOpen])

  useEffect(() => {
    localStorage.setItem('layr-ds-bar-open', String(dsBarOpen))
  }, [dsBarOpen])

  const packFontLabel =
    findGoogleFont(pack.tokens.googleFontId ?? '')?.family ??
    pack.tokens.fontFamily.split(',')[0]?.replace(/'/g, '').trim() ??
    'Default'

  const globalDeviceId = sceneDeviceId(
    scene,
    defaultDeviceId(activePlatform),
  )
  const deviceMixed = sceneHasMixedDevices(scene)

  const onGlobalDeviceChange = async (deviceId: string) => {
    // All view: apply page by page (each page reflows its own rows).
    const scopes = allPages ? scene.pages.map((p) => ({ ...scene, activePageId: p.id })) : [scene]
    const mutations = scopes.flatMap((s) =>
      applyDeviceToAllScreens(s, deviceId, activePlatform, platforms),
    )
    if (mutations.length > 0) await mutate(mutations)
  }

  const onPlatformChange = async (platform: TargetPlatform) => {
    if (platform === activePlatform) return
    const data = await setActivePlatform(platform, activeId)
    replaceScene(data.scene, data.revision)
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

  const onSelectProject = async (projectId: string) => {
    if (projectId === activeId) return
    const data = await switchProject(projectId)
    replaceScene(data.scene, data.revision)
    setSelection(null)
    syncSelection(null)
  }

  const onCreateProject = async (input: {
    name: string
    platforms: TargetPlatform[]
  }) => {
    const data = await createProject(input.name, input.platforms)
    if (data.scene) {
      replaceScene(data.scene, data.revision)
    }
    setSelection(null)
    syncSelection(null)
  }

  const onDuplicateProject = async (projectId: string) => {
    const data = await duplicateProject(projectId)
    replaceScene(data.scene, data.revision)
    setSelection(null)
    syncSelection(null)
  }

  const onDeleteProject = async (projectId: string) => {
    const data = await deleteProject(projectId)
    replaceScene(data.scene, data.revision)
    setSelection(null)
    syncSelection(null)
  }

  return (
    <div
      className={`app ${sidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`}
    >
      <ProjectsSidebar
        open={sidebarOpen}
        projects={projects}
        recentProjects={recentProjects}
        activeId={activeId}
        onSelect={(id) => {
          void onSelectProject(id)
        }}
        onNewProject={() => setNewProjectOpen(true)}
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

      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onCreate={onCreateProject}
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
          platforms={platforms}
          activePlatform={activePlatform}
          onActivePlatformChange={(p) => {
            void onPlatformChange(p)
          }}
          fidelity={fidelity}
          onFidelityChange={(f) => {
            void setFidelity(f, activeId)
          }}
        />
        <SettingsMenu themeMode={themeMode} onThemeChange={setThemeMode} />

        {error && <div className="scene-error">{error}</div>}

        <Canvas
          scene={loading ? EMPTY_SCENE : scene}
          selection={selection}
          onSelect={(next) => {
            setSelection(next)
            syncSelection(next)
          }}
          scale={scale}
          onScaleChange={setScale}
          mutate={mutate}
          platforms={platforms}
          activePlatform={activePlatform}
          fidelity={fidelity}
          allPages={allPages}
          onOpenPage={(pageId) => {
            setAllPages(false)
            if (pageId !== scene.activePageId) void mutate({ op: 'setActivePage', pageId })
          }}
          onScreenInserted={(screenId) => {
            const next = { kind: 'screen' as const, screenId }
            setSelection(next)
            syncSelection(next)
          }}
        />

        <div className="chrome-bottom-stack">
          <PagesBar
            scene={loading ? EMPTY_SCENE : scene}
            mutate={mutate}
            allActive={allPages}
            onShowAll={() => setAllPages(true)}
            onActivePageChange={(pageId) => {
              setAllPages(false)
              const stillVisible =
                selection &&
                scene.screens.some(
                  (s) => s.id === selection.screenId && s.pageId === pageId,
                )
              if (!stillVisible) {
                setSelection(null)
                syncSelection(null)
              }
            }}
          />
          <footer className="chrome-bottom">
            <div className="chrome-zoom">
              <button
                type="button"
                className="chrome-btn"
                onClick={() =>
                  setScale((s) => Math.max(0.1, +(s - 0.1).toFixed(2)))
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
              onRelease={() => {
                void releaseController().catch(() => {})
              }}
            />
            <div
              className="chrome-selection"
              title="Selection synced for the agent — refer to this in chat"
            >
              {selectionLabel(selection)}
              {platforms.length > 1 && (
                <span className="chrome-platform-tag"> · {activePlatform}</span>
              )}
              {scene.pages.length > 1 && (
                <span className="chrome-platform-tag">
                  {' '}
                  · {allPages
                    ? 'All pages'
                    : (scene.pages.find((p) => p.id === scene.activePageId)?.name ?? 'Page')}
                </span>
              )}
            </div>
          </footer>
        </div>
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
