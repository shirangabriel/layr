import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import { ContextMenu, type ContextMenuItem } from '../ContextMenu'
import { UndoToast, type UndoToastState } from '../UndoToast'
import type { Fidelity, TargetPlatform } from '../projects/types'
import { FlowsLayer } from './FlowsLayer'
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
import { computeSections } from '../scene/sections'
import { arrangeByJourney } from '../scene/journey-layout'
import { flowLayout } from '../scene/flow-layout'
import { ROW_Y_TOLERANCE, SCREEN_GAP, reflowForExtents, type ScreenExtent } from '../scene/layout'
import { TEXT_PROP } from '../scene/tree/edit'
import { useTreeEditing } from './useTreeEditing'
import type { Journey, MobileScreen as MobileScreenData } from '../scene/types'
import { MobileScreen as MobileScreenView } from './MobileScreen'
import type { Comment, FeedbackShape } from '../agent-protocol/types'
import { FeedbackMarks, FeedbackPanel } from './Feedback'
import { useFeedback } from './useFeedback'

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
  /** Show column grids over screens (⌃G). */
  layoutGrid?: boolean
  /** Show every flow arrow (⇧F); otherwise only the selection's and the journey's. */
  showFlows?: boolean
  /** Highlighted journey: numbered steps, other screens dimmed. */
  journey?: Journey | null
  /** "All" view: every page as a titled section on one canvas. */
  allPages?: boolean
  /** All view without section panels: every page's screens, one after another. */
  allFlat?: boolean
  /** Screens grow to fit their content instead of stopping at the device height. */
  fullLength?: boolean
  /** Every screen state inline to the right of its screen, by default. */
  showStates?: boolean
  /** Open a page from its section title (All view). */
  onOpenPage?: (pageId: string) => void
  /** One row per journey, in journey order (display only). */
  byJourney?: boolean
  /** Highlight a journey from its row title (Arrange by journey). */
  onActivateJourney?: (journeyId: string) => void
  /** Select a screen, switching page if needed (reference cards in Arrange by journey). */
  onFocusScreen?: (screenId: string) => void
  /** Glide to a screen (switching page if needed); a new `id` asks again for the same screen. */
  frameRequest?: { screenId: string; id: number } | null
  projectId: string
  feedbackOpen: boolean
  onFeedbackOpenChange: (open: boolean) => void
  onRevealFeedback: (comment: Comment) => Promise<void>
}

/** Screen actions in All view act on the screen's own page. */
/** A stable function that always calls the latest `fn` (for props of memoized children). */
function useLatestCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn)
  useLayoutEffect(() => {
    ref.current = fn
  })
  return useCallback((...args: A) => ref.current(...args), [])
}

function sceneForScreenPage(scene: Scene, pageId: string): Scene {
  return scene.activePageId === pageId ? scene : { ...scene, activePageId: pageId }
}

const MIN_SCALE = 0.1
const MAX_SCALE = 3
const ZOOM_STEP = 1.1
const UNDO_MS = 5000
const VIEW_ANIMATION_MS = 520
/** Room left around a screen the canvas glides to (the toolbars float over the canvas). */
const FOCUS_MARGIN = { top: 104, bottom: 96, side: 64 }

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
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable || !!target.closest('.props-panel, .journeys-panel')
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
  layoutGrid = false,
  showFlows = false,
  journey = null,
  allPages = false,
  allFlat = false,
  fullLength = false,
  showStates = false,
  onOpenPage,
  byJourney = false,
  onActivateJourney,
  onFocusScreen,
  frameRequest,
  projectId,
  feedbackOpen,
  onFeedbackOpenChange,
  onRevealFeedback,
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
  const feedback = useFeedback(projectId, feedbackOpen)
  const [showResolvedFeedback, setShowResolvedFeedback] = useState(false)
  const [focusedPin, setFocusedPin] = useState<string>()
  const [pinToReveal, setPinToReveal] = useState<{ comment: Comment; state: string } | null>(null)
  const setFeedbackError = feedback.setError
  const markingFeedback = feedbackOpen && feedback.marking && !feedback.draft
  const feedbackItems = feedback.items
  const frameMarks = useMemo(() => {
    const byFrame = new Map<string, { comment: Comment; number: number }[]>()
    feedbackItems.forEach((comment, index) => {
      const mark = comment.feedback
      if (!mark || (!showResolvedFeedback && comment.status === 'resolved')) return
      const key = JSON.stringify([comment.target.screenId, mark.state, mark.layout, mark.fullLength])
      const item = { comment, number: index + 1 }
      const existing = byFrame.get(key)
      if (existing) existing.push(item)
      else byFrame.set(key, [item])
    })
    return byFrame
  }, [feedbackItems, showResolvedFeedback])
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

  const revealPin = useLatestCallback((comment: Comment) => {
    if (!comment.feedback) return
    const request = { comment, state: comment.feedback.state }
    onFeedbackOpenChange(true)
    setFocusedPin(comment.id)
    void onRevealFeedback(comment).then(() => setPinToReveal(request), (err: Error) => setFeedbackError(err.message))
  })

  useEffect(() => {
    if (!pinToReveal || pinToReveal.comment.feedback?.projectId !== projectId) return
    const comment = pinToReveal.comment
    const viewport = viewportRef.current
    if (!viewport) return
    let frameRequest = requestAnimationFrame(() => {
      frameRequest = requestAnimationFrame(() => {
        const pin = viewport.querySelector<HTMLElement>(`[data-pin-id="${CSS.escape(comment.id)}"]`)
        const source = viewport.querySelector<HTMLElement>(`[data-feedback-frame="${CSS.escape(comment.target.screenId)}"]`)
        const target = pin ?? source
        if (!target) {
          setFeedbackError('The marked screen is outside the current canvas view.')
          setPinToReveal(null)
          return
        }
        setFeedbackError(pin ? '' : 'This pin was marked in a different screen state or orientation. Its crop is still available.')
        const box = target.getBoundingClientRect()
        const view = viewport.getBoundingClientRect()
        const panelWidth = viewport.querySelector('.feedback-panel')?.getBoundingClientRect().width ?? 0
        setPan((p) => ({
          x: p.x + view.left + (view.width - panelWidth) / 2 - (box.left + box.width / 2),
          y: p.y + view.top + view.height * .42 - (box.top + (pin ? box.height / 2 : 40)),
        }))
        setPinToReveal(null)
      })
    })
    return () => cancelAnimationFrame(frameRequest)
  }, [pinToReveal, scene.activePageId, activePlatform, fullLength, projectId, setFeedbackError])

  sceneRef.current = scene
  menuRef.current = menu
  panRef.current = pan
  scaleRef.current = scale

  // Animated moves of the view (choosing a journey glides to its entry screen). Any wheel, drag
  // or zoom by the user stops one.
  const viewAnimation = useRef<number | null>(null)
  const stopViewAnimation = useCallback(() => {
    if (viewAnimation.current !== null) cancelAnimationFrame(viewAnimation.current)
    viewAnimation.current = null
  }, [])
  useEffect(() => stopViewAnimation, [stopViewAnimation])
  const animateView = useCallback(
    (toPan: { x: number; y: number }, toScale: number) => {
      stopViewAnimation()
      const viewport = viewportRef.current
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (!viewport || reduceMotion) {
        setPan(toPan)
        onScaleChange(toScale)
        return
      }
      // Glide the world point at the viewport centre while zooming geometrically, so pan and zoom
      // move together instead of the target drifting across the screen.
      const fromPan = panRef.current
      const fromScale = scaleRef.current
      const cx = viewport.clientWidth / 2
      const cy = viewport.clientHeight / 2
      const from = { x: (cx - fromPan.x) / fromScale, y: (cy - fromPan.y) / fromScale }
      const to = { x: (cx - toPan.x) / toScale, y: (cy - toPan.y) / toScale }
      const start = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / VIEW_ANIMATION_MS)
        if (t >= 1) {
          viewAnimation.current = null
          setPan(toPan)
          onScaleChange(toScale)
          return
        }
        const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
        const scaleNow = fromScale * (toScale / fromScale) ** e
        setPan({
          x: cx - (from.x + (to.x - from.x) * e) * scaleNow,
          y: cy - (from.y + (to.y - from.y) * e) * scaleNow,
        })
        onScaleChange(scaleNow)
        viewAnimation.current = requestAnimationFrame(step)
      }
      viewAnimation.current = requestAnimationFrame(step)
    },
    [onScaleChange, stopViewAnimation],
  )

  const zoomAt = useCallback(
    (clientX: number, clientY: number, nextScale: number) => {
      stopViewAnimation()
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
    [onScaleChange, stopViewAnimation],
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
      if ((e.target as Element | null)?.closest?.('.feedback-panel')) return
      stopViewAnimation()
      // A selected screen whose content overflows scrolls like a phone until it hits an end.
      if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        const scroller = (e.target as Element | null)?.closest?.('.screen-selected .tree-root')
        if (scroller) {
          const down = e.deltaY > 0
          const canScroll = down
            ? scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1
            : scroller.scrollTop > 0
          if (canScroll) return
        }
      }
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
  }, [zoomAt, stopViewAnimation])

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    stopViewAnimation()
    const target = e.target as HTMLElement
    if (target.closest('.context-menu') || target.closest('.undo-toast')) return

    const onScreen = !!target.closest('.mobile-screen')

    // Press on a layout-tree node: select / start a drag (auto-layout reorder).
    if (!spaceHeldRef.current && tree.onPointerDown(e)) {
      setMenu(null)
      return
    }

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
    markingFeedback && !spaceHeld ? 'is-marking-feedback' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const menuScreen =
    menu?.kind === 'screen'
      ? scene.screens.find((s) => s.id === menu.screenId)
      : null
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

  const tree = useTreeEditing({ sceneRef, selection, mutate, onSelect, showUndo, scale })

  const menuTreeScreen =
    menu?.kind === 'element' ? scene.screens.find((s) => s.id === menu.screenId) : undefined
  const menuTreeNode =
    menu?.kind === 'element' ? menuTreeScreen?.nodes?.[menu.elementId] : undefined
  const menuIsRoot = !!menuTreeNode && menuTreeScreen?.root === menuTreeNode.id
  const menuItems: ContextMenuItem[] =
    menu?.kind === 'screen'
      ? [
          { id: 'duplicate', label: 'Duplicate screen', shortcut: '⌘D' },
          ...(menuScreen?.root && tree.canPaste() ? [{ id: 'paste', label: 'Paste', shortcut: '⌘V' }] : []),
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
          { id: 'delete', label: 'Delete screen', danger: true, shortcut: '⌫' },
        ]
      : menu?.kind === 'element' && menuTreeNode
        ? [
            ...(TEXT_PROP[menuTreeNode.component] ? [{ id: 'edit-text', label: 'Edit text', shortcut: '↵' }] : []),
            { id: 'duplicate', label: 'Duplicate', shortcut: '⌘D', disabled: menuIsRoot },
            { id: 'copy', label: 'Copy', shortcut: '⌘C' },
            { id: 'cut', label: 'Cut', shortcut: '⌘X', disabled: menuIsRoot },
            { id: 'paste', label: 'Paste', shortcut: '⌘V', disabled: !tree.canPaste() },
            { id: 'move-up', label: 'Move earlier', shortcut: '⌥↑', disabled: menuIsRoot },
            { id: 'move-down', label: 'Move later', shortcut: '⌥↓', disabled: menuIsRoot },
            { id: 'select-parent', label: 'Select parent', shortcut: '⇧↵' },
            { id: 'copy-id', label: 'Copy element id' },
            { id: 'delete', label: 'Delete', danger: true, shortcut: '⌫', disabled: menuIsRoot },
          ]
        : menu?.kind === 'element'
          ? [
              { id: 'copy-id', label: 'Copy element id' },
              { id: 'delete', label: 'Delete', danger: true },
            ]
          : []


  const onMenuAction = (action: string) => runAction(menuRef.current, action)

  /** Screen / element actions, shared by the context menu and keyboard shortcuts. */
  const runAction = async (current: MenuState, action: string) => {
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
        if (action === 'paste') {
          await tree.paste({ kind: 'screen', screenId: current.screenId })
          return
        }
        if (action === 'duplicate') {
          // Node ids only need to be unique per screen, so the tree copies as-is.
          const used = new Set(currentScene.screens.map((s) => s.id))
          let id = `${screen.id}-copy`
          for (let n = 2; used.has(id); n++) id = `${screen.id}-copy-${n}`
          const row = currentScene.screens.filter(
            (s) => s.pageId === screen.pageId && Math.abs(s.y - screen.y) <= ROW_Y_TOLERANCE,
          )
          const x = Math.max(...row.map((s) => s.x + s.width)) + SCREEN_GAP
          const copy: MobileScreen = { ...structuredClone(screen), id, name: `${screen.name} copy`, x }
          await mutate({ op: 'addScreen', screen: copy })
          onSelect({ kind: 'screen', screenId: id })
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
          const { screenId, elementId } = current
          if (action === 'copy-id') await copyText(elementId)
          if (action === 'copy') tree.copyNode(screenId, elementId)
          if (action === 'cut') {
            tree.copyNode(screenId, elementId)
            await tree.deleteNode(screenId, elementId, false)
          }
          if (action === 'paste') await tree.paste({ kind: 'element', screenId, elementId })
          if (action === 'delete') await tree.deleteNode(screenId, elementId)
          if (action === 'duplicate') await tree.duplicateNode(screenId, elementId)
          if (action === 'move-up') await tree.nudge(screenId, elementId, -1)
          if (action === 'move-down') await tree.nudge(screenId, elementId, 1)
          if (action === 'select-parent') tree.selectParent(screenId, elementId)
          if (action === 'edit-text') tree.startEdit(screenId, elementId)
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

  // Keyboard shortcuts for a selected screen (element shortcuts live in useTreeEditing).
  const runActionRef = useRef(runAction)
  const selectionRef = useRef(selection)
  useEffect(() => {
    runActionRef.current = runAction
    selectionRef.current = selection
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const sel = selectionRef.current
      if (sel?.kind !== 'screen' || isTypingTarget(e.target)) return
      const mod = e.metaKey || e.ctrlKey
      const target: MenuState = { kind: 'screen', screenId: sel.screenId, x: 0, y: 0 }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        void runActionRef.current(target, 'delete')
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        void runActionRef.current(target, 'duplicate')
      } else if (e.key === 'Escape') {
        onSelect(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onSelect])

  // Screens drawn bigger than their frame (full length, inline states) report their size;
  // neighbours move out of the way on screen only (stored coordinates stay as they are).
  const [extents, setExtents] = useState<Record<string, ScreenExtent>>({})
  const onExtent = useCallback((id: string, e: ScreenExtent) => {
    setExtents((m) => (m[id]?.width === e.width && m[id]?.height === e.height ? m : { ...m, [id]: e }))
  }, [])
  const extentOf = useCallback((s: MobileScreenData) => extents[s.id], [extents])
  const laidOut = useMemo(
    () => ({ ...scene, screens: reflowForExtents(scene.screens, extentOf) }),
    [scene, extentOf],
  )

  // Arrange by journey: one row per journey over the screens in view (this page, or every page in All).
  const arranged = useMemo(() => {
    if (!byJourney) return null
    const inView = allPages ? scene.screens : screensOnActivePage(scene)
    return arrangeByJourney(inView, scene.journeys ?? [], { extentOf, allScreens: scene.screens, pages: scene.pages })
  }, [byJourney, allPages, scene, extentOf])
  // Flow view (arrows on): screens laid out as a wireflow so the arrows run in tidy lanes.
  // Display-only: turning arrows off puts every screen back where it was saved.
  const flow = useMemo(() => {
    if (!showFlows || byJourney) return null
    const inView = allPages ? scene.screens : screensOnActivePage(scene)
    return flowLayout(inView, { extentOf, journeys: scene.journeys ?? [], pages: scene.pages })
  }, [showFlows, byJourney, allPages, scene, extentOf])
  const screenName = (id: string) => scene.screens.find((s) => s.id === id)?.name ?? id

  // Memoized so frames keep their identity across pans and zooms (MobileScreen is memoized).
  const sections = useMemo(
    () => (allPages && !arranged && !flow ? computeSections(laidOut, { extentOf, flat: allFlat }) : []),
    [allPages, arranged, flow, laidOut, extentOf, allFlat],
  )
  const visible: MobileScreenData[] = useMemo(
    () =>
      arranged || flow
        ? scene.screens.flatMap((s) => {
            const at = (arranged ?? flow)!.positions.get(s.id)
            return at ? [{ ...s, ...at }] : []
          })
        : allPages
        ? sections.flatMap((sec) => sec.screens.map((s) => ({ ...s, y: s.y + sec.dy })))
        : screensOnActivePage(laidOut),
    [arranged, flow, allPages, sections, laidOut, scene.screens],
  )

  // Turning the flow view on or off moves every screen: keep the selected screen (or the one
  // nearest the middle of the view) where it was on screen, so you don't lose your place.
  const flowOn = !!flow
  const lastVisible = useRef(visible)
  const lastFlowOn = useRef(flowOn)
  useLayoutEffect(() => {
    const before = lastVisible.current
    lastVisible.current = visible
    if (lastFlowOn.current === flowOn) return
    lastFlowOn.current = flowOn
    const viewport = viewportRef.current
    if (!viewport || !before.length) return
    const p = panRef.current
    const k = scaleRef.current
    const cx = (viewport.clientWidth / 2 - p.x) / k
    const cy = (viewport.clientHeight / 2 - p.y) / k
    const dist = (s: MobileScreenData) => Math.hypot(s.x + s.width / 2 - cx, s.y + Math.min(s.height, 400) / 2 - cy)
    const anchorScreen =
      before.find((s) => s.id === selectionRef.current?.screenId) ??
      before.reduce((a, b) => (dist(b) < dist(a) ? b : a))
    const now = visible.find((s) => s.id === anchorScreen.id)
    if (!now) return
    stopViewAnimation()
    setPan({ x: p.x - (now.x - anchorScreen.x) * k, y: p.y - (now.y - anchorScreen.y) * k })
  }, [visible, flowOn, stopViewAnimation])

  // Stable props for every frame, so panning and zooming don't re-render them.
  const getScene = useCallback(() => sceneRef.current, [])
  const onSelectScreen = useLatestCallback((screenId: string) => onSelect({ kind: 'screen', screenId }))
  const onSelectElement = useLatestCallback((screenId: string, elementId: string) =>
    onSelect({ kind: 'element', screenId, elementId }),
  )
  const onScreenContextMenu = useCallback((screenId: string, x: number, y: number) => setMenu({ kind: 'screen', screenId, x, y }), [])
  const onElementContextMenu = useCallback(
    (screenId: string, elementId: string, x: number, y: number) => setMenu({ kind: 'element', screenId, elementId, x, y }),
    [],
  )
  const onFrameInserted = useLatestCallback((screenId: string) => onScreenInserted?.(screenId))
  const feedbackPreviewFrame = feedback.preview?.frame.dataset
  const feedbackPreviewShape = feedback.preview?.shape
  const feedbackDraft = feedback.draft
  const renderFeedback = useCallback(
    (screenId: string, state: string, layout: string, extended: boolean) => {
      const items = frameMarks.get(JSON.stringify([screenId, state, layout, extended]))
      const focusedShape = feedbackOpen ? items?.find(({ comment }) => comment.id === focusedPin)?.comment.feedback?.shape : undefined
      let shape: FeedbackShape | undefined = focusedShape?.kind === 'rect' ? focusedShape : undefined
      const preview = feedbackPreviewFrame
      if (preview?.feedbackFrame === screenId && preview.feedbackState === state &&
        preview.feedbackLayout === layout && preview.feedbackFullLength === String(extended)) shape = feedbackPreviewShape
      const draft = feedbackDraft
      if (draft?.screenId === screenId && draft.feedback.state === state &&
        draft.feedback.layout === layout && draft.feedback.fullLength === extended) shape = draft.feedback.shape
      return (items?.length || shape) ? <FeedbackMarks items={items} activeShape={shape} onFocus={revealPin} /> : null
    },
    [frameMarks, feedbackOpen, focusedPin, feedbackPreviewFrame, feedbackPreviewShape, feedbackDraft, revealPin],
  )

  // Choosing a journey glides the canvas to its entry screen (the first step): the frame fills the
  // space between the toolbars (never past 100%), top-aligned when it's a long full-length frame.
  const frameScreen = useCallback(
    (s: MobileScreenData) => {
      const viewport = viewportRef.current
      if (!viewport) return
      const el = viewport.querySelector<HTMLElement>(`.mobile-screen[data-screen-id="${CSS.escape(s.id)}"]`)
      const width = el?.offsetWidth || s.width
      const availW = viewport.clientWidth - 2 * FOCUS_MARGIN.side
      const availH = viewport.clientHeight - FOCUS_MARGIN.top - FOCUS_MARGIN.bottom
      const toScale = clampScale(Math.min(1, availW / width, availH / s.height))
      animateView(
        {
          x: FOCUS_MARGIN.side + (availW - width * toScale) / 2 - s.x * toScale,
          y: FOCUS_MARGIN.top + Math.max(0, (availH - s.height * toScale) / 2) - s.y * toScale,
        },
        toScale,
      )
    },
    [animateView],
  )
  // Clicking a journey arrow glides to the screen it points to (the next step).
  const followJourneyArrow = useLatestCallback((screenId: string) => {
    const target = visible.find((s) => s.id === screenId)
    if (target) frameScreen(target)
  })
  const openPage = useLatestCallback((pageId: string) => onOpenPage?.(pageId))
  const journeyId = journey?.id ?? null
  const entryScreenId = journey?.steps[0]
  const lastJourneyId = useRef<string | null>(null)
  const journeyFocus = useRef<{ screenId: string; pageAsked: number } | null>(null)
  // The left panel's Screens list asks for a screen the same way.
  const lastFrameRequest = useRef<number | null>(null)
  useEffect(() => {
    if (journeyId !== lastJourneyId.current) {
      lastJourneyId.current = journeyId
      journeyFocus.current = journeyId && entryScreenId ? { screenId: entryScreenId, pageAsked: 0 } : null
    }
    if (frameRequest && frameRequest.id !== lastFrameRequest.current) {
      lastFrameRequest.current = frameRequest.id
      journeyFocus.current = { screenId: frameRequest.screenId, pageAsked: 0 }
    }
    const focus = journeyFocus.current
    if (!focus) return
    const target = visible.find((s) => s.id === focus.screenId)
    if (!target) {
      // The entry screen is on another page: open it, then glide once its screens are drawn.
      const stored = scene.screens.find((s) => s.id === focus.screenId)
      const otherPage = stored && !allPages && stored.pageId !== scene.activePageId
      if (otherPage && !focus.pageAsked) {
        focus.pageAsked = Date.now()
        openPage(stored.pageId)
      } else if (!otherPage || Date.now() - focus.pageAsked > 2000) {
        journeyFocus.current = null
      }
      return
    }
    // A frame later, so a page that just opened (and the reflow around inline states) is laid out.
    const frame = requestAnimationFrame(() => {
      journeyFocus.current = null
      frameScreen(target)
    })
    return () => cancelAnimationFrame(frame)
  }, [journeyId, entryScreenId, frameRequest, visible, scene.screens, scene.activePageId, allPages, openPage, frameScreen])

  // Dots every 24 world px, thinned out when zoomed out so they don't turn into noise.
  let dotStep = 24 * scale
  while (dotStep < 12) dotStep *= 2

  return (
    <div
      ref={viewportRef}
      className={`canvas-viewport ${modeClass}`}
      style={{ backgroundSize: `${dotStep}px ${dotStep}px`, backgroundPosition: `${pan.x}px ${pan.y}px` }}
      onPointerDown={onPointerDown}
      onPointerDownCapture={(e) => { if (!spaceHeldRef.current) feedback.begin(e) }}
      onPointerMoveCapture={feedback.move}
      onPointerUpCapture={feedback.end}
      onPointerCancelCapture={feedback.cancelGesture}
      onLostPointerCapture={feedback.cancelGesture}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => {
        if (!markingFeedback) tree.onDoubleClick(e)
      }}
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
        <SketchPackOverride active={fidelity === 'wireframe'}>
        {arranged?.rows.map((row) => (
          <section
            key={row.key}
            className={`canvas-section canvas-journey-row ${row.journeyId && row.journeyId === journey?.id ? 'is-current' : ''}`}
            style={{ left: row.x, top: row.y, width: row.width, height: row.height }}
            aria-label={row.title}
          >
            {row.journeyId ? (
              <button
                type="button"
                className="canvas-section-title"
                title={journey?.id === row.journeyId ? row.title : `Highlight “${row.title}”`}
                onClick={(e) => {
                  e.stopPropagation()
                  onActivateJourney?.(row.journeyId!)
                }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {row.title}
                <span className="canvas-section-meta">
                  {row.count} {row.count === 1 ? 'step' : 'steps'}
                </span>
              </button>
            ) : (
              <span className="canvas-section-title is-static">
                {row.title}
                <span className="canvas-section-meta">
                  {row.count} {row.count === 1 ? 'screen' : 'screens'}
                </span>
              </span>
            )}
            {row.refs.map((ref) => (
              <button
                key={`${ref.screenId}-${ref.step}`}
                type="button"
                className="canvas-journey-ref"
                style={{ left: ref.x - row.x, top: ref.y - row.y, width: ref.width, height: ref.height }}
                title={`Show “${screenName(ref.screenId)}”`}
                onClick={(e) => {
                  e.stopPropagation()
                  onFocusScreen?.(ref.screenId)
                }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <span className="canvas-journey-ref-step">{ref.step}</span>
                <strong>{screenName(ref.screenId)}</strong>
                <small>{ref.kind === 'other-page' ? `On page “${ref.where}”` : ref.kind === 'same-row' ? 'Earlier in this row' : `Drawn in “${ref.where}”`}</small>
              </button>
            ))}
          </section>
        ))}
        {allPages && !allFlat && !arranged && !flow &&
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
        {visible.map((screen) => (
          <MobileScreenView
            key={screen.id}
            screen={screen}
            components={scene.components}
            getScene={getScene}
            // Only the frame the selection is on gets it, so selecting doesn't redraw every frame.
            selection={selection?.screenId === screen.id ? selection : null}
            inspectMode={optionHeld}
            platforms={platforms}
            activePlatform={activePlatform}
            fidelity={fidelity}
            layoutGrid={layoutGrid}
            dimmed={!!journey && !journey.steps.includes(screen.id)}
            onSelectScreen={onSelectScreen}
            onSelectElement={onSelectElement}
            onScreenContextMenu={onScreenContextMenu}
            onElementContextMenu={onElementContextMenu}
            mutate={mutate}
            onScreenInserted={onFrameInserted}
            fullLength={fullLength}
            // Flow view: states fold into their chips, so columns stay narrow and no arrow runs
            // behind a row of state frames (a screen's own "side by side" chip still opens them).
            showStates={showStates && !flow}
            onExtent={onExtent}
            feedbackPreview={pinToReveal?.comment.target.screenId === screen.id ? pinToReveal : undefined}
            renderFeedback={renderFeedback}
          />
        ))}
        </SketchPackOverride>
        <FlowsLayer
          scene={scene}
          screens={visible}
          selection={selection}
          showAll={showFlows}
          journey={journey}
          scale={scale}
          flow={flow}
          onFollow={followJourneyArrow}
        />
      </div>

      {visible.length === 0 && !allPages && !arranged?.rows.length && (
        <div className="canvas-empty">
          <p className="canvas-empty-hint">
            Ask your agent to add a screen — or use + to insert one
          </p>
        </div>
      )}

      {tree.overlay}

      {feedbackOpen && (
        <FeedbackPanel
          feedback={feedback}
          scene={scene}
          focused={focusedPin}
          showResolved={showResolvedFeedback}
          onShowResolvedChange={setShowResolvedFeedback}
          onFocus={revealPin}
          onClose={() => onFeedbackOpenChange(false)}
        />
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
