import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import { ContextMenu, type ContextMenuItem } from '../ContextMenu'
import { UndoToast, type UndoToastState } from '../UndoToast'
import type { Fidelity, TargetPlatform } from '../projects/types'
import { SketchPackOverride } from '../elements/tree/SketchPackOverride'
import type { SceneMutation } from '../scene/mutations'
import {
  removeScreenAndReflow,
  restoreScreenAndReflow,
} from '../scene/remove-screen'
import {
  screensOnActivePage,
  type MobileScreen,
  type Scene,
  type Selection,
  type UIElement,
} from '../scene/types'
import type { TreeNode } from '../scene/tree/types'
import { computeSections } from '../scene/sections'
import type { MobileScreen as MobileScreenData } from '../scene/types'
import { MobileScreen as MobileScreenView } from './MobileScreen'

interface Props {
  scene: Scene
  selection: Selection
  onSelect: (selection: Selection) => void
  scale: number
  onScaleChange: (scale: number) => void
  mutate: (mutations: SceneMutation | SceneMutation[]) => Promise<Scene>
  onScreenInserted?: (screenId: string) => void
  platforms?: TargetPlatform[]
  activePlatform?: TargetPlatform
  fidelity?: Fidelity
  /** "All" view: every page as a titled section on one canvas. */
  allPages?: boolean
  /** Open a page from its section title (All view). */
  onOpenPage?: (pageId: string) => void
}

/** Screen actions in All view act on the screen's own page. */
function sceneForScreenPage(scene: Scene, pageId: string): Scene {
  return scene.activePageId === pageId ? scene : { ...scene, activePageId: pageId }
}

const MIN_SCALE = 0.1
const MAX_SCALE = 3
const ZOOM_STEP = 1.1
const UNDO_MS = 5000

function clampScale(n: number) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, n))
}

type MenuState =
  | { kind: 'screen'; screenId: string; x: number; y: number }
  | {
      kind: 'element'
      screenId: string
      elementId: string
      x: number
      y: number
    }
  | null

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    window.prompt('Copy id:', text)
  }
}

export function Canvas({
  scene,
  selection,
  onSelect,
  scale,
  onScaleChange,
  mutate,
  onScreenInserted,
  platforms = ['mobile'],
  activePlatform = 'mobile',
  fidelity = 'hifi',
  allPages = false,
  onOpenPage,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef(scene)
  const menuRef = useRef<MenuState>(null)
  const [pan, setPan] = useState({ x: 80, y: 60 })
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [optionHeld, setOptionHeld] = useState(false)
  const [isPanning, setIsPanning] = useState(false)
  const [menu, setMenu] = useState<MenuState>(null)
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null)
  const spaceHeldRef = useRef(false)
  const optionHeldRef = useRef(false)
  const panRef = useRef(pan)
  const scaleRef = useRef(scale)
  const drag = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)

  sceneRef.current = scene
  menuRef.current = menu
  panRef.current = pan
  scaleRef.current = scale

  const zoomAt = useCallback(
    (clientX: number, clientY: number, nextScale: number) => {
      const rect = viewportRef.current?.getBoundingClientRect()
      if (!rect) return
      const next = clampScale(nextScale)
      const current = scaleRef.current
      if (next === current) return
      const mx = clientX - rect.left
      const my = clientY - rect.top
      const ratio = next / current
      const p = panRef.current
      setPan({
        x: mx - (mx - p.x) * ratio,
        y: my - (my - p.y) * ratio,
      })
      onScaleChange(next)
    },
    [onScaleChange],
  )

  const zoomByFactor = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const rect = viewportRef.current?.getBoundingClientRect()
      const cx = clientX ?? (rect ? rect.left + rect.width / 2 : 0)
      const cy = clientY ?? (rect ? rect.top + rect.height / 2 : 0)
      zoomAt(cx, cy, scaleRef.current * factor)
    },
    [zoomAt],
  )

  useEffect(() => {
    const setOption = (held: boolean) => {
      optionHeldRef.current = held
      setOptionHeld(held)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') {
        setOption(true)
      }

      if (isTypingTarget(e.target)) return

      const mod = e.metaKey || e.ctrlKey
      if (mod && (e.key === '=' || e.key === '+' || e.code === 'Equal')) {
        e.preventDefault()
        setMenu(null)
        zoomByFactor(ZOOM_STEP)
        return
      }
      if (mod && (e.key === '-' || e.key === '_' || e.code === 'Minus')) {
        e.preventDefault()
        setMenu(null)
        zoomByFactor(1 / ZOOM_STEP)
        return
      }
      if (mod && (e.key === '0' || e.code === 'Digit0')) {
        e.preventDefault()
        setMenu(null)
        zoomAt(
          (viewportRef.current?.getBoundingClientRect().left ?? 0) +
            (viewportRef.current?.clientWidth ?? 0) / 2,
          (viewportRef.current?.getBoundingClientRect().top ?? 0) +
            (viewportRef.current?.clientHeight ?? 0) / 2,
          1,
        )
        return
      }

      if (e.code !== 'Space' && e.key !== ' ') return
      if (e.repeat) return
      e.preventDefault()
      spaceHeldRef.current = true
      setSpaceHeld(true)
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || e.code === 'AltLeft' || e.code === 'AltRight') {
        setOption(false)
      }
      if (e.code !== 'Space' && e.key !== ' ') return
      spaceHeldRef.current = false
      setSpaceHeld(false)
    }

    const syncOptionFromEvent = (e: KeyboardEvent | MouseEvent) => {
      if (e.altKey !== optionHeldRef.current) setOption(e.altKey)
    }

    const onBlur = () => {
      spaceHeldRef.current = false
      setSpaceHeld(false)
      setOption(false)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('keydown', syncOptionFromEvent)
    window.addEventListener('keyup', syncOptionFromEvent)
    window.addEventListener('mousemove', syncOptionFromEvent)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('keydown', syncOptionFromEvent)
      window.removeEventListener('keyup', syncOptionFromEvent)
      window.removeEventListener('mousemove', syncOptionFromEvent)
      window.removeEventListener('blur', onBlur)
    }
  }, [zoomAt, zoomByFactor])

  // Trackpad: two-finger scroll pans; pinch / ctrl·cmd+scroll zooms (Figma-style).
  useEffect(() => {
    const el = viewportRef.current
    if (!el) return

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setMenu(null)

      // Pinch-to-zoom is reported as wheel + ctrlKey on Chrome/Safari/Firefox.
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * 0.01)
        zoomAt(e.clientX, e.clientY, scaleRef.current * factor)
        return
      }

      setPan((p) => ({
        x: p.x - e.deltaX,
        y: p.y - e.deltaY,
      }))
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('.context-menu') || target.closest('.undo-toast')) return

    const onScreen = !!target.closest('.mobile-screen')

    if (!spaceHeldRef.current) {
      if (!onScreen) {
        onSelect(null)
        setMenu(null)
      }
      return
    }

    setMenu(null)
    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    }
    setIsPanning(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current || drag.current.pointerId !== e.pointerId) return
    setPan({
      x: drag.current.originX + (e.clientX - drag.current.startX),
      y: drag.current.originY + (e.clientY - drag.current.startY),
    })
  }

  const onPointerUp = (e: PointerEvent) => {
    if (drag.current?.pointerId === e.pointerId) {
      drag.current = null
      setIsPanning(false)
    }
  }

  const modeClass = [
    isPanning ? 'is-panning' : '',
    !isPanning && spaceHeld ? 'is-pan-ready' : '',
    optionHeld ? 'is-inspecting' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const menuScreen =
    menu?.kind === 'screen'
      ? scene.screens.find((s) => s.id === menu.screenId)
      : null
  const menuItems: ContextMenuItem[] =
    menu?.kind === 'screen'
      ? [
          { id: 'copy-id', label: 'Copy screen id' },
          {
            id: 'toggle-status-bar',
            label:
              menuScreen?.statusBar === false
                ? 'Show status bar'
                : 'Hide status bar',
          },
          {
            id: 'toggle-home-indicator',
            label:
              menuScreen?.homeIndicator === false
                ? 'Show home indicator'
                : 'Hide home indicator',
          },
          { id: 'delete', label: 'Delete screen', danger: true },
        ]
      : menu?.kind === 'element'
        ? [
            { id: 'copy-id', label: 'Copy element id' },
            { id: 'delete', label: 'Delete', danger: true },
          ]
        : []

  const showUndo = useCallback(
    (message: string, restore: () => Promise<void>) => {
      const id = `undo-${Date.now()}`
      setUndoToast({
        id,
        message,
        durationMs: UNDO_MS,
        onUndo: async () => {
          setUndoToast(null)
          await restore()
        },
        onDismiss: () => {
          setUndoToast((t) => (t?.id === id ? null : t))
        },
      })
    },
    [],
  )

  const onMenuAction = async (action: string) => {
    const current = menuRef.current
    const target = current ? sceneRef.current.screens.find((s) => s.id === current.screenId) : null
    const currentScene =
      allPages && target ? sceneForScreenPage(sceneRef.current, target.pageId) : sceneRef.current
    if (!current) return

    try {
      if (current.kind === 'screen') {
        const screen = currentScene.screens.find((s) => s.id === current.screenId)
        if (!screen) return

        if (action === 'copy-id') {
          await copyText(current.screenId)
          return
        }
        if (action === 'toggle-status-bar') {
          const next = screen.statusBar === false
          await mutate({
            op: 'updateScreen',
            screenId: current.screenId,
            props: { statusBar: next },
          })
          return
        }
        if (action === 'toggle-home-indicator') {
          const next = screen.homeIndicator === false
          await mutate({
            op: 'updateScreen',
            screenId: current.screenId,
            props: { homeIndicator: next },
          })
          return
        }
        if (action === 'delete') {
          const snapshot: MobileScreen = structuredClone(screen)
          const mutations = removeScreenAndReflow(
            currentScene,
            current.screenId,
          )
          if (!mutations) return
          await mutate(mutations)
          onSelect(null)
          showUndo(`Deleted “${snapshot.name}”`, async () => {
            const latest = sceneRef.current
            await mutate(restoreScreenAndReflow(latest, snapshot))
            onSelect({ kind: 'screen', screenId: snapshot.id })
          })
          return
        }
      }

      if (current.kind === 'element') {
        const screen = currentScene.screens.find((s) => s.id === current.screenId)
        const treeNode = screen?.nodes?.[current.elementId]
        if (screen && treeNode) {
          if (action === 'copy-id') {
            await copyText(current.elementId)
            return
          }
          if (action === 'delete') {
            const nodes = screen.nodes!
            if (current.elementId === screen.root) return
            const parent = Object.values(nodes).find((n) => n.children?.includes(current.elementId))
            if (!parent) return
            const index = parent.children!.indexOf(current.elementId)
            // Nested snapshot (children inline) so addNode restores the whole subtree.
            const nest = (id: string): TreeNode => {
              const n = nodes[id]!
              return n.children ? { ...n, children: n.children.map(nest) as unknown as string[] } : { ...n }
            }
            const snapshot = structuredClone(nest(current.elementId))
            const screenId = current.screenId
            await mutate({ op: 'removeNode', screenId, nodeId: current.elementId })
            onSelect({ kind: 'screen', screenId })
            showUndo(`${treeNode.component} deleted`, async () => {
              await mutate({ op: 'addNode', screenId, parentId: parent.id, node: snapshot, index })
              onSelect({ kind: 'element', screenId, elementId: snapshot.id })
            })
          }
          return
        }
        const element = screen?.elements.find((el) => el.id === current.elementId)
        if (!screen || !element) return

        if (action === 'copy-id') {
          await copyText(current.elementId)
          return
        }
        if (action === 'delete') {
          const snapshot: UIElement = structuredClone(element)
          const screenId = current.screenId
          await mutate({
            op: 'removeElement',
            screenId,
            elementId: current.elementId,
          })
          onSelect({ kind: 'screen', screenId })
          showUndo('Element deleted', async () => {
            await mutate({
              op: 'addElement',
              screenId,
              element: snapshot,
            })
            onSelect({
              kind: 'element',
              screenId,
              elementId: snapshot.id,
            })
          })
        }
      }
    } catch (err) {
      console.error(err)
      window.alert(err instanceof Error ? err.message : 'Action failed')
    }
  }

  const sections = allPages ? computeSections(scene) : []
  const visible: { screen: MobileScreenData; scene: Scene }[] = allPages
    ? sections.flatMap((sec) => {
        const pageScene = sceneForScreenPage(scene, sec.page.id)
        return sec.screens.map((s) => ({ screen: { ...s, y: s.y + sec.dy }, scene: pageScene }))
      })
    : screensOnActivePage(scene).map((s) => ({ screen: s, scene }))

  return (
    <div
      ref={viewportRef}
      className={`canvas-viewport ${modeClass}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onContextMenu={(e) => {
        if (!(e.target as HTMLElement).closest('.mobile-screen')) {
          e.preventDefault()
          setMenu(null)
        }
      }}
    >
      <div
        className="canvas-world"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
        }}
      >
        <div className="canvas-grid" aria-hidden />
        <SketchPackOverride active={fidelity === 'wireframe'}>
        {allPages &&
          sections.map((sec) => (
            <section
              key={sec.page.id}
              className={`canvas-section ${sec.page.id === scene.activePageId ? 'is-current' : ''}`}
              style={{ left: sec.x, top: sec.y, width: sec.width, height: sec.height }}
              aria-label={sec.page.name}
            >
              <button
                type="button"
                className="canvas-section-title"
                title={`Open “${sec.page.name}”`}
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenPage?.(sec.page.id)
                }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {sec.page.name}
                <span className="canvas-section-meta">
                  {sec.screens.length} {sec.screens.length === 1 ? 'screen' : 'screens'}
                </span>
              </button>
              {sec.empty && (
                <div
                  className="canvas-section-empty"
                  style={{ left: sec.empty.x - sec.x, top: sec.empty.y - sec.y, width: sec.empty.width, height: sec.empty.height }}
                >
                  No screens yet
                </div>
              )}
            </section>
          ))}
        {visible.map(({ screen, scene: screenScene }) => (
          <MobileScreenView
            key={screen.id}
            screen={screen}
            scene={screenScene}
            selection={selection}
            inspectMode={optionHeld}
            platforms={platforms}
            activePlatform={activePlatform}
            fidelity={fidelity}
            onSelectScreen={(screenId) => onSelect({ kind: 'screen', screenId })}
            onSelectElement={(screenId, elementId) =>
              onSelect({ kind: 'element', screenId, elementId })
            }
            onScreenContextMenu={(screenId, x, y) =>
              setMenu({ kind: 'screen', screenId, x, y })
            }
            onElementContextMenu={(screenId, elementId, x, y) =>
              setMenu({ kind: 'element', screenId, elementId, x, y })
            }
            mutate={mutate}
            onScreenInserted={onScreenInserted}
          />
        ))}
        </SketchPackOverride>
      </div>

      {visible.length === 0 && !allPages && (
        <div className="canvas-empty">
          <p className="canvas-empty-hint">
            Ask your agent to add a screen — or use + to insert one
          </p>
        </div>
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItems}
          onAction={(id) => {
            void onMenuAction(id)
          }}
          onClose={() => setMenu(null)}
        />
      )}

      <UndoToast toast={undoToast} />
    </div>
  )
}
