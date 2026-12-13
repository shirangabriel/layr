import { useCallback, useEffect, useRef, useState } from 'react'
import { Canvas } from './canvas/Canvas'
import { useAgentProtocol } from './agent-protocol/useAgentProtocol'
import { answerRender } from './canvas/captureScreens'
import { RenderStage } from './canvas/RenderStage'
import { needsStage } from './canvas/render-jobs'
import type { RenderRequest } from './agent-protocol/useAgentProtocol'
import { ControllerChip } from './ControllerChip'
import { DesignSystemBar } from './DesignSystemBar'
import {
  DesignSystemProvider,
  useDesignSystem,
} from './design-system/DesignSystemContext'
import { findGoogleFont } from './design-system/fonts'
import { NewProjectModal } from './NewProjectModal'
import { ImportFigmaModal } from './ImportFigmaModal'
import { DevicePreviewModal } from './DevicePreviewModal'
import { PagesBar } from './PagesBar'
import { ProjectsSidebar } from './ProjectsSidebar'
import { useProjects, type ThemePatch } from './projects/useProjects'
import { takeLegacyTheme } from './design-system/storage'
import { reviewDefaults, type ProjectReviewView, type TargetPlatform } from './projects/types'
import { SettingsMenu } from './SettingsMenu'
import {
  applyDeviceToAllScreens,
  sceneDeviceId,
  sceneHasMixedDevices,
} from './scene/device-actions'
import { defaultDeviceId } from './scene/devices'
import { useScene } from './scene/useScene'
import { useHistory } from './scene/useHistory'
import { ShortcutsPanel } from './ShortcutsPanel'
import { WhatsNew } from './WhatsNew'
import { PropertiesPanel } from './PropertiesPanel'
import { JourneysPanel } from './JourneysPanel'
import { EMPTY_SCENE, type Scene, type Selection } from './scene/types'
import { syncSelection } from './selectionSync'
import {
  applyTheme,
  loadThemeMode,
  saveThemeMode,
  type ThemeMode,
} from './theme'

/** This browser's review-view toggles for one project; `base` = the project default it overrode. */
type ReviewOverride = Partial<Record<keyof ProjectReviewView, { base: boolean; on: boolean }>>

function readReviewOverride(key: string): ReviewOverride {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as ReviewOverride) : {}
  } catch {
    return {}
  }
}

/**
 * Screens in the project (and on the open page when the project has several pages), plus their
 * states (loading, empty, error…), counted whether or not states are shown on the canvas.
 */
function ScreenCount({ scene, allPages }: { scene: Scene; allPages: boolean }) {
  const page = !allPages && scene.pages.length > 1 ? scene.pages.find((p) => p.id === scene.activePageId) : undefined
  const screens = page ? scene.screens.filter((s) => s.pageId === page.id) : scene.screens
  const total = scene.screens.length
  const states = screens.reduce((n, s) => n + (s.states?.length ?? 0), 0)
  const withStates = screens.filter((s) => s.states?.length).length
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const where = page ? `on “${page.name}”` : 'in this project'
  const title = [
    page ? `${screens.length} of ${total} screens are ${where}.` : `${count(total, 'screen', 'screens')} ${where}.`,
    states
      ? `${count(withStates, 'screen has', 'screens have')} ${count(states, 'state', 'states')}: ${count(screens.length + states, 'frame', 'frames')} with states side by side.`
      : 'No screen states yet.',
  ].join(' ')
  return (
    <span className="chrome-screen-count" title={title}>
      {page ? `${screens.length} of ${count(total, 'screen', 'screens')}` : count(total, 'screen', 'screens')}
      {states > 0 && ` · ${count(states, 'state', 'states')}`}
    </span>
  )
}

function selectionLabel(selection: Selection): string {
  if (!selection) return 'Nothing selected'
  if (selection.kind === 'screen') return `screen · ${selection.screenId}`
  return `element · ${selection.screenId} / ${selection.elementId}`
}

function AppShell({ projectsApi }: { projectsApi: ReturnType<typeof useProjects> }) {
  const {
    projects,
    activeId,
    activeProject,
    recentProjects,
    createProject,
    setActivePlatform,
    setFidelity,
    setReviewView,
    switchProject,
    renameProject,
    duplicateProject,
    deleteProject,
  } = projectsApi
  const { scene, loading, error, mutate: rawMutate, replaceScene } = useScene(activeId)
  // Every canvas edit goes through history so it can be undone (⌘Z) / redone (⇧⌘Z).
  const history = useHistory(scene, rawMutate, activeId)
  const mutate = history.mutate
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [propsOpen, setPropsOpen] = useState(() => localStorage.getItem('layr-props-open') !== 'false')
  useEffect(() => {
    localStorage.setItem('layr-props-open', String(propsOpen))
  }, [propsOpen])
  // Flows: all arrows (⇧F) vs only the selection's; journeys panel; highlighted journey per project.
  const [showFlows, setShowFlows] = useState(() => localStorage.getItem('layr-show-flows') === 'true')
  const [journeysOpen, setJourneysOpen] = useState(() => localStorage.getItem('layr-journeys-open') === 'true')
  const [feedbackProject, setFeedbackProject] = useState<string | null>(null)
  const feedbackOpen = !!activeId && feedbackProject === activeId
  const [activeJourneyByProject, setActiveJourneyByProject] = useState<Record<string, string | null>>({})
  useEffect(() => {
    localStorage.setItem('layr-show-flows', String(showFlows))
    localStorage.setItem('layr-journeys-open', String(journeysOpen))
  }, [showFlows, journeysOpen])
  // Column overlay (⌃G): view-only, remembered per browser.
  const [layoutGrid, setLayoutGrid] = useState(() => localStorage.getItem('layr-layout-grid') === 'true')
  useEffect(() => {
    localStorage.setItem('layr-layout-grid', String(layoutGrid))
  }, [layoutGrid])
  // Review views: every screen state inline beside its screen (⇧S) and screens at full content
  // length (⇧L). The project decides how the canvas opens (on unless set otherwise); this
  // browser's own toggle wins for that project until the project default changes.
  const projectReview = reviewDefaults(activeProject?.review)
  const reviewKey = `layr-review:${activeId}`
  const [reviewByKey, setReviewByKey] = useState<Record<string, ReviewOverride>>({})
  const reviewOverride = reviewByKey[reviewKey] ?? readReviewOverride(reviewKey)
  const reviewView = (key: keyof ProjectReviewView) => {
    const o = reviewOverride[key]
    return o && o.base === projectReview[key] ? o.on : projectReview[key]
  }
  const showStates = reviewView('showStates')
  const fullLength = reviewView('fullLength')
  const toggleReview = (key: keyof ProjectReviewView) => {
    const next: ReviewOverride = { ...reviewOverride, [key]: { base: projectReview[key], on: !reviewView(key) } }
    localStorage.setItem(reviewKey, JSON.stringify(next))
    setReviewByKey((m) => ({ ...m, [reviewKey]: next }))
  }
  const toggleReviewRef = useRef(toggleReview)
  useEffect(() => {
    toggleReviewRef.current = toggleReview
  })
  /** Make this browser's view the project's default (and drop the override). */
  const saveReviewDefaults = (review: ProjectReviewView) => {
    void setReviewView(review)
      .then(() => {
        localStorage.removeItem(reviewKey)
        setReviewByKey((m) => ({ ...m, [reviewKey]: {} }))
      })
      .catch((err: unknown) => console.error('[layr] review view', err))
  }
  const [historyNote, setHistoryNote] = useState<string | null>(null)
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
  const [devicePreviewOpen, setDevicePreviewOpen] = useState(false)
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
  const [importOpen, setImportOpen] = useState(false)
  const [importFile, setImportFile] = useState<File | null>(null)
  const [fileOver, setFileOver] = useState(false)

  // Dropped images become project assets; the selected Image / Avatar / PhotoTile (or Icon, for an SVG) uses it.
  const dropTarget = useRef<{ selection: Selection; scene: Scene; mutate: typeof mutate }>({ selection, scene, mutate })
  dropTarget.current = { selection, scene, mutate }
  const [assetNote, setAssetNote] = useState<string | null>(null)
  const uploadAssets = useCallback(async (files: File[]) => {
    const names: string[] = []
    try {
      for (const f of files) {
        const r = await fetch(`/api/v1/assets?name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f })
        const body = (await r.json()) as { asset?: { name: string; ref: string }; error?: string }
        if (!r.ok || !body.asset) throw new Error(body.error ?? 'Upload failed')
        names.push(body.asset.ref)
      }
      const { selection: sel, scene: sc, mutate: m } = dropTarget.current
      const node = sel?.kind === 'element' ? sc.screens.find((x) => x.id === sel.screenId)?.nodes?.[sel.elementId] : undefined
      const ref = names[0]!
      if (sel?.kind === 'element' && node) {
        const prop = ['Image', 'Avatar', 'PhotoTile'].includes(node.component) ? 'src' : node.component === 'Icon' && ref.endsWith('.svg') ? 'name' : null
        if (prop) {
          await m({ op: 'updateNode', screenId: sel.screenId, nodeId: node.id, props: { [prop]: ref, ...(node.component === 'PhotoTile' ? { kind: 'photo' } : {}) } })
          setAssetNote(`Added ${ref} to ${node.id}`)
          return
        }
      }
      setAssetNote(`Uploaded ${names.join(', ')}; reference it as ${names.length > 1 ? 'asset:<name>' : ref}`)
    } catch (err) {
      setAssetNote(err instanceof Error ? err.message : String(err))
    }
  }, [])
  useEffect(() => {
    if (!assetNote) return
    const t = setTimeout(() => setAssetNote(null), 5000)
    return () => clearTimeout(t)
  }, [assetNote])

  // Drop a Figma export (.json) anywhere on Layr to import it; images become assets.
  useEffect(() => {
    const isFileDrag = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')
    let depth = 0
    const onEnter = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      depth += 1
      setFileOver(true)
    }
    const onLeave = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setFileOver(false)
    }
    const onOver = (e: DragEvent) => {
      if (isFileDrag(e)) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      e.preventDefault()
      depth = 0
      setFileOver(false)
      const files = Array.from(e.dataTransfer?.files ?? [])
      const images = files.filter((f) => /^image\/(svg\+xml|png|jpeg|webp|gif)$/.test(f.type))
      if (images.length) {
        void uploadAssets(images)
        return
      }
      const file = files[0]
      if (!file) return
      setImportFile(file)
      setImportOpen(true)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [uploadAssets])
  // Renders of another layout (web, mobile:landscape…) or a screen state go through the off-screen stage, one at a time.
  const [stageJobs, setStageJobs] = useState<RenderRequest[]>([])
  const { controller, releaseController } = useAgentProtocol((req) => {
    if (needsStage(req, fullLength)) setStageJobs((jobs) => [...jobs, req])
    else void answerRender(scene, req)
  })

  const activeJourneyId = activeJourneyByProject[activeId] ?? null
  const activeJourney = scene.journeys?.find((j) => j.id === activeJourneyId) ?? null
  const setActiveJourney = (id: string | null) => setActiveJourneyByProject((m) => ({ ...m, [activeId]: id }))
  const focusScreen = (screenId: string) => {
    const target = scene.screens.find((s) => s.id === screenId)
    if (!target) return
    if (!allPages && target.pageId !== scene.activePageId) void mutate({ op: 'setActivePage', pageId: target.pageId })
    const next = { kind: 'screen' as const, screenId }
    setSelection(next)
    syncSelection(next)
  }
  const selectedTreeScreen =
    selection?.kind === 'element'
      ? scene.screens.find((s) => s.id === selection.screenId && s.nodes?.[selection.elementId])
      : undefined
  const platforms = activeProject?.platforms ?? ['mobile']
  const activePlatform = activeProject?.activePlatform ?? 'mobile'
  const fidelity = activeProject?.fidelity === 'wireframe' ? 'wireframe' : 'hifi'
  // "All" pages view is a per-project canvas view preference (not scene data).
  const allPagesKey = `layr-all-pages:${activeId}`
  const [allPagesByKey, setAllPagesByKey] = useState<Record<string, boolean>>({})
  // Always offered, even with one page, so the tabs don't change when pages are added or removed.
  const allPages = allPagesByKey[allPagesKey] ?? localStorage.getItem(allPagesKey) === 'true'
  const [allFlat, setAllFlat] = useState(() => localStorage.getItem('layr-all-flat') === 'true')
  const toggleAllFlat = () => {
    localStorage.setItem('layr-all-flat', String(!allFlat))
    setAllFlat(!allFlat)
  }
  const setAllPages = (on: boolean) => {
    localStorage.setItem(allPagesKey, String(on))
    setAllPagesByKey((m) => ({ ...m, [allPagesKey]: on }))
  }
  // "Arrange by journey": one canvas row per journey, display only; a per-project view preference.
  const byJourneyKey = `layr-by-journey:${activeId}`
  const [byJourneyByKey, setByJourneyByKey] = useState<Record<string, boolean>>({})
  const byJourney =
    !!scene.journeys?.length && (byJourneyByKey[byJourneyKey] ?? localStorage.getItem(byJourneyKey) === 'true')
  const setByJourney = (on: boolean) => {
    localStorage.setItem(byJourneyKey, String(on))
    setByJourneyByKey((m) => ({ ...m, [byJourneyKey]: on }))
  }

  useEffect(() => {
    localStorage.setItem('layr-sidebar-open', String(sidebarOpen))
  }, [sidebarOpen])

  useEffect(() => {
    localStorage.setItem('layr-ds-bar-open', String(dsBarOpen))
  }, [dsBarOpen])

  const runHistory = async (dir: 'undo' | 'redo') => {
    try {
      const label = await (dir === 'undo' ? history.undo() : history.redo())
      if (!label) return
      setHistoryNote(`${dir === 'undo' ? 'Undid' : 'Redid'}: ${label}`)
      window.setTimeout(() => setHistoryNote((n) => (n?.endsWith(label) ? null : n)), 1600)
    } catch (err) {
      setHistoryNote(err instanceof Error ? err.message : 'Undo failed')
    }
  }
  const runHistoryRef = useRef(runHistory)
  useEffect(() => {
    runHistoryRef.current = runHistory
  })

  // Global shortcuts: undo / redo / shortcut help. Text fields keep their own undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') {
        e.preventDefault()
        void runHistoryRef.current(e.shiftKey ? 'redo' : 'undo')
      } else if (mod && k === 'y') {
        e.preventDefault()
        void runHistoryRef.current('redo')
      } else if (e.shiftKey && !mod && !e.altKey && k === 'f') {
        e.preventDefault()
        setShowFlows((f) => !f)
      } else if (e.shiftKey && !mod && !e.altKey && k === 'l') {
        e.preventDefault()
        toggleReviewRef.current('fullLength')
      } else if (e.shiftKey && !mod && !e.altKey && k === 's') {
        e.preventDefault()
        toggleReviewRef.current('showStates')
      } else if (e.ctrlKey && !e.metaKey && !e.altKey && k === 'g') {
        e.preventDefault()
        setLayoutGrid((g) => !g)
      } else if (!mod && !e.altKey && !e.shiftKey && !e.repeat && k === 'c') {
        e.preventDefault()
        setFeedbackProject((id) => id === activeId ? null : activeId)
      } else if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) {
        e.preventDefault()
        setShortcutsOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeId])

  // Undo/redo (or an agent) can remove what's selected: fall back gracefully.
  useEffect(() => {
    if (!selection) return
    const screen = scene.screens.find((s) => s.id === selection.screenId)
    const stillThere =
      screen &&
      (selection.kind === 'screen' ||
        !!screen.nodes?.[selection.elementId] ||
        screen.elements.some((el) => el.id === selection.elementId))
    if (stillThere) return
    const next: Selection = screen ? { kind: 'screen', screenId: screen.id } : null
    setSelection(next)
    syncSelection(next)
  }, [scene, selection])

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
        onImportFigma={() => {
          setImportFile(null)
          setImportOpen(true)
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

      {shortcutsOpen && <ShortcutsPanel onClose={() => setShortcutsOpen(false)} />}
      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onCreate={onCreateProject}
      />
      <ImportFigmaModal
        open={importOpen}
        initialFile={importFile}
        hasProject={!!activeId}
        onClose={() => {
          setImportOpen(false)
          setImportFile(null)
        }}
      />
      {devicePreviewOpen && (() => {
        // The selected screen, else the first one on the page.
        const id = selection?.screenId ?? scene.screens.find((x) => x.pageId === scene.activePageId)?.id ?? null
        return (
          <DevicePreviewModal
            screenId={id}
            screenName={scene.screens.find((x) => x.id === id)?.name}
            onClose={() => setDevicePreviewOpen(false)}
          />
        )
      })()}
      {fileOver && !importOpen && <div className="app-drop-hint">Drop a Figma export to import it, or images to add them as assets</div>}
      {assetNote && <div className="app-toast" role="status">{assetNote}</div>}

      <div className="app-main">
        <WhatsNew
          onShowFlows={() => setShowFlows(true)}
          onOpenJourneys={() => setJourneysOpen(true)}
          onImportFigma={() => setImportOpen(true)}
        />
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
        <SettingsMenu
          themeMode={themeMode}
          onThemeChange={setThemeMode}
          review={activeProject ? { project: projectReview, current: { showStates, fullLength }, onSave: saveReviewDefaults } : undefined}
        />

        {!feedbackOpen && selectedTreeScreen && selection?.kind === 'element' && (
          <PropertiesPanel
            key={`${selectedTreeScreen.id}/${selection.elementId}`}
            scene={scene}
            onFocusScreen={focusScreen}
            screen={selectedTreeScreen}
            nodeId={selection.elementId}
            platform={activePlatform}
            mutate={mutate}
            open={propsOpen}
            onOpenChange={setPropsOpen}
          />
        )}

        {journeysOpen && (
          <JourneysPanel
            scene={scene}
            selection={selection}
            mutate={mutate}
            activeId={activeJourney?.id ?? null}
            onActivate={setActiveJourney}
            onFocusScreen={focusScreen}
            allPages={allPages}
            onShowAll={() => setAllPages(true)}
            byJourney={byJourney}
            onToggleByJourney={() => setByJourney(!byJourney)}
            onClose={() => setJourneysOpen(false)}
          />
        )}

        {error && <div className="scene-error">{error}</div>}

        {stageJobs[0] && !loading && (
          <RenderStage
            key={stageJobs[0].requestId}
            job={stageJobs[0]}
            scene={scene}
            platforms={platforms}
            activePlatform={activePlatform}
            fidelity={fidelity}
            onDone={() => setStageJobs((jobs) => jobs.slice(1))}
          />
        )}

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
          layoutGrid={layoutGrid}
          showFlows={showFlows}
          fullLength={fullLength}
          showStates={showStates}
          journey={activeJourney}
          allPages={allPages}
          allFlat={allFlat}
          byJourney={byJourney}
          onActivateJourney={(id) => setActiveJourney(activeJourney?.id === id ? null : id)}
          onFocusScreen={focusScreen}
          projectId={activeId}
          feedbackOpen={feedbackOpen}
          onFeedbackOpenChange={(open) => setFeedbackProject(open ? activeId : null)}
          onRevealFeedback={async (pin) => {
            const target = scene.screens.find((s) => s.id === pin.target.screenId)
            if (!target || !pin.feedback) throw new Error('The screen for this pin no longer exists.')
            const platform = pin.feedback.layout.split(':')[0] as TargetPlatform
            if (!platforms.includes(platform)) throw new Error('The layout for this pin is no longer available.')
            if (platform !== activePlatform) await onPlatformChange(platform)
            if (target.root && pin.feedback.fullLength !== fullLength) toggleReview('fullLength')
            setByJourney(false)
            if (!allPages && scene.activePageId !== target.pageId) await mutate({ op: 'setActivePage', pageId: target.pageId })
          }}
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
            allFlat={allFlat}
            onToggleFlat={toggleAllFlat}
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
            <div className="chrome-history" role="group" aria-label="History">
              <button
                type="button"
                className="chrome-btn"
                disabled={!history.canUndo}
                title={history.canUndo ? `Undo ${history.undoLabel} (⌘Z)` : 'Nothing to undo'}
                aria-label="Undo"
                onClick={() => void runHistory('undo')}
              >
                ↶
              </button>
              <button
                type="button"
                className="chrome-btn"
                disabled={!history.canRedo}
                title={history.canRedo ? `Redo ${history.redoLabel} (⇧⌘Z)` : 'Nothing to redo'}
                aria-label="Redo"
                onClick={() => void runHistory('redo')}
              >
                ↷
              </button>
              <button
                type="button"
                className="chrome-btn"
                title="Keyboard shortcuts (?)"
                aria-label="Keyboard shortcuts"
                onClick={() => setShortcutsOpen((o) => !o)}
              >
                ⌘
              </button>
              <button
                type="button"
                className={`chrome-btn ${layoutGrid ? 'is-on' : ''}`}
                title={`${layoutGrid ? 'Hide' : 'Show'} layout grid (⌃G)`}
                aria-label="Layout grid"
                aria-pressed={layoutGrid}
                onClick={() => setLayoutGrid((g) => !g)}
              >
                ▥
              </button>
              <button
                type="button"
                className={`chrome-btn ${showFlows ? 'is-on' : ''}`}
                title={showFlows ? 'Hide the arrows and put screens back where they were (⇧F)' : 'Flow view: lay screens out left to right with every arrow (⇧F). On screen only.'}
                aria-label="Flow arrows"
                aria-pressed={showFlows}
                onClick={() => setShowFlows((f) => !f)}
              >
                ⇢
              </button>
              <button
                type="button"
                className={`chrome-btn chrome-btn-text ${showStates ? 'is-on' : ''}`}
                title={`${showStates ? 'Hide' : 'Show'} every screen state beside its screen (⇧S)`}
                aria-pressed={showStates}
                onClick={() => toggleReview('showStates')}
              >
                ⧉ States
              </button>
              <button
                type="button"
                className={`chrome-btn chrome-btn-text ${fullLength ? 'is-on' : ''}`}
                title={`${fullLength ? 'Clip screens to the device height' : 'Show screens at their full length'} (⇧L)`}
                aria-pressed={fullLength}
                onClick={() => toggleReview('fullLength')}
              >
                ↕ Full length
              </button>
              <button
                type="button"
                className={`chrome-btn chrome-btn-text ${devicePreviewOpen ? 'is-on' : ''}`}
                title="Preview the selected screen on your phone (QR code)"
                aria-pressed={devicePreviewOpen}
                onClick={() => setDevicePreviewOpen((o) => !o)}
              >
                ▯ Device
              </button>
              <button
                type="button"
                className={`chrome-btn chrome-btn-text ${feedbackOpen ? 'is-on' : ''}`}
                title="Mark canvas feedback (C)"
                aria-pressed={feedbackOpen}
                onClick={() => setFeedbackProject(feedbackOpen ? null : activeId)}
              >
                Feedback
              </button>
              <button
                type="button"
                className={`chrome-btn chrome-btn-text chrome-journeys-btn ${journeysOpen ? 'is-on' : ''}`}
                title={
                  (activeJourney ? `Highlighted journey: ${activeJourney.name}. ` : '') +
                  `${scene.journeys?.length ?? 0} ${scene.journeys?.length === 1 ? 'journey' : 'journeys'}`
                }
                aria-pressed={journeysOpen}
                onClick={() => setJourneysOpen((o) => !o)}
              >
                {activeJourney ? (
                  <>
                    Journey: <span className="chrome-journeys-name">{activeJourney.name}</span>
                  </>
                ) : (
                  `Journeys${scene.journeys?.length ? ` (${scene.journeys.length})` : ''}`
                )}
              </button>
              {byJourney && (
                <button
                  type="button"
                  className="chrome-btn chrome-btn-text is-on"
                  title="Screens are arranged one row per journey (on screen only). Click to go back to the saved layout."
                  aria-pressed
                  onClick={() => setByJourney(false)}
                >
                  ▤ By journey
                </button>
              )}
              {historyNote && <span className="chrome-history-note">{historyNote}</span>}
            </div>
            <div className="chrome-zoom">
              {!loading && <ScreenCount scene={scene} allPages={allPages} />}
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
  const projectsApi = useProjects()
  const { activeProject, setTheme } = projectsApi
  const onThemeChange = useCallback(
    (patch: ThemePatch) => {
      void setTheme(patch).catch((err: unknown) => console.error('[layr] theme', err))
    },
    [setTheme],
  )
  // Themes used to live in this browser's localStorage: move them into the
  // first project opened that has no theme yet.
  const activeThemeless = !!activeProject && !activeProject.theme
  useEffect(() => {
    if (!activeThemeless) return
    const legacy = takeLegacyTheme()
    if (legacy) onThemeChange(legacy)
  }, [activeThemeless, onThemeChange])
  return (
    <DesignSystemProvider projectId={activeProject?.id} theme={activeProject?.theme} onThemeChange={onThemeChange}>
      <AppShell projectsApi={projectsApi} />
    </DesignSystemProvider>
  )
}
