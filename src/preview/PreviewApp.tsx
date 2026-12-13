/**
 * Preview on device: one screen, full screen, at the phone's real size (`/preview?screen=<id>`).
 * Same layout tree and renderer as the canvas, without the device frame: the phone draws its own
 * status bar and home indicator, so the tree sits inside the real safe areas. Tap actions move
 * between screens (browser back works), rotating the phone shows the landscape layout, and edits
 * arrive live. Long-press anywhere for the screen list, states, journeys and motion platform.
 *
 * Navigation plays native motion (docs/native-motion.md): each screen is a layer in a stack, and a
 * tap action's transition intent plays as the phone's own platform does it (iOS push and card,
 * Material shared axis and predictive back, web crossfade), with the back gestures to match.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { DesignSystemProvider, useDesignSystem } from '../design-system/DesignSystemContext'
import { ElementView } from '../elements/ElementView'
import { TreeView } from '../elements/tree/TreeView'
import { SketchPackOverride } from '../elements/tree/SketchPackOverride'
import { motionPlatformForDevice, motionPlatformForUserAgent } from '../motion/platform'
import { play, Scrub, type Part, type Run } from '../motion/play'
import { transitionFor } from '../motion/scene'
import { CARD_GAP, CARD_RADIUS, cardBehind, planTransition, type TransitionPlan } from '../motion/transitions'
import { isMotionPlatform, MOTION_PLATFORMS, type MotionPlatform, type TransitionIntent } from '../motion/types'
import type { TargetPlatform } from '../projects/types'
import { useProjects } from '../projects/useProjects'
import { getDevice } from '../scene/devices'
import { elementsForOrientation } from '../scene/orientation-layout'
import { projectScreen } from '../scene/platform-layout'
import { DEFAULT_STATE, applyScreenState, findState } from '../scene/tree/states'
import type { MobileScreen, Scene } from '../scene/types'
import { useScene } from '../scene/useScene'
import './preview.css'
import { firstScreenId, iosBarStyleFor, isEdgeToEdge } from './status-bar'

const noop = () => {}
const LONG_PRESS_MS = 550
/** Opened from the Home Screen: no browser bars, and iOS's status bar style is fixed for the session. */
const STANDALONE =
  (navigator as Navigator & { standalone?: boolean }).standalone === true ||
  window.matchMedia('(display-mode: standalone)').matches
const DEVICE_OS = motionPlatformForUserAgent(navigator.userAgent, navigator.maxTouchPoints)
/** In a Safari tab, Safari owns the edge swipe back (with its own animation). */
const SAFARI_OWNS_EDGE = DEVICE_OS === 'ios' && !STANDALONE
/** Width of the edge that starts a back swipe, and the strip at the top of a card or sheet. */
const EDGE = 20
const GRAB = 32

/** One-off tips, each shown once per device. */
const TIPS = {
  edge: 'Add to Home Screen to see this screen edge to edge',
  menu: 'Long-press anywhere for screens and states',
} as const
type Tip = keyof typeof TIPS
const tipKey = (tip: Tip) => `layr.preview.tip.${tip}`
function tipSeen(tip: Tip): boolean {
  try {
    return Boolean(localStorage.getItem(tipKey(tip)))
  } catch {
    return false
  }
}

type MotionChoice = MotionPlatform | 'auto'
const MOTION_KEY = 'layr.preview.motion'
function readMotionChoice(): MotionChoice {
  const q = new URLSearchParams(window.location.search).get('motion')
  if (isMotionPlatform(q)) return q
  try {
    const v = localStorage.getItem(MOTION_KEY)
    return isMotionPlatform(v) ? v : 'auto'
  } catch {
    return 'auto'
  }
}

/** A screen in the navigation stack, and how it arrived. Mirrors the browser history. */
interface Entry {
  key: number
  /** Position in the browser history (history.state.index). */
  index: number
  screen: string | null
  state: string
  intent: TransitionIntent
  /** Shown as an iOS card over the screen below it. */
  card: boolean
}
type HistoryState = { layr: 1; entry: Entry }
const isHistoryState = (v: unknown): v is HistoryState => Boolean(v && typeof v === 'object' && (v as HistoryState).layr === 1)

type Anim = { id: number; kind: 'forward' | 'back' | 'gesture'; plan: TransitionPlan }

function readParams() {
  const q = new URLSearchParams(window.location.search)
  return { screen: q.get('screen'), state: q.get('state') ?? DEFAULT_STATE }
}

/** Keep the token (a home-screen web app has its own cookies) and change screen / state. */
function urlFor(screen: string, state: string): string {
  const q = new URLSearchParams(window.location.search)
  q.set('screen', screen)
  if (state === DEFAULT_STATE) q.delete('state')
  else q.set('state', state)
  return `${window.location.pathname}?${q.toString()}`
}

function setMeta(name: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.name = name
    document.head.appendChild(el)
  }
  el.content = content
}

/** The phone's safe areas (notch, home indicator) in px; 0 in a browser tab, which has its own bars. */
function useSafeArea() {
  const probe = useRef<HTMLDivElement>(null)
  const [insets, setInsets] = useState({ top: 0, bottom: 0 })
  useEffect(() => {
    const measure = () => {
      const el = probe.current
      if (!el) return
      const cs = getComputedStyle(el)
      const top = parseFloat(cs.paddingTop) || 0
      const bottom = parseFloat(cs.paddingBottom) || 0
      setInsets((p) => (p.top === top && p.bottom === bottom ? p : { top, bottom }))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  return { probe, insets }
}

function useViewport() {
  const read = () => ({ width: window.innerWidth, height: window.innerHeight })
  const [vp, setVp] = useState(read)
  useEffect(() => {
    const on = () => setVp(read())
    window.addEventListener('resize', on)
    window.addEventListener('orientationchange', on)
    return () => {
      window.removeEventListener('resize', on)
      window.removeEventListener('orientationchange', on)
    }
  }, [])
  return vp
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

interface LayerProps {
  entry: Entry
  scene: Scene
  platform: TargetPlatform
  orientation: 'portrait' | 'landscape'
  fidelity: 'wireframe' | 'hifi'
  insets: { top: number; bottom: number }
  width: number
  style?: CSSProperties
  layerRef: (key: number, el: HTMLDivElement | null) => void
  /** Called once the layer and its sheets / dialogs are in the DOM (before the first paint). */
  onReady: (key: number) => void
}

/** One screen of the stack, filling the phone (or a card on it). */
function ScreenLayer({ entry, scene, platform, orientation, fidelity, insets, width, style, layerRef, onReady }: LayerProps) {
  const { pack } = useDesignSystem()
  const raw = scene.screens.find((s) => s.id === entry.screen)
  const screen: MobileScreen | undefined = useMemo(() => (raw ? projectScreen(raw, platform) : undefined), [raw, platform])
  const stateName = raw?.states?.some((s) => s.name === entry.state) ? entry.state : DEFAULT_STATE
  const nodes = useMemo(
    () => (raw?.nodes ? applyScreenState(raw.nodes, findState(raw.states, stateName)) : {}),
    [raw, stateName],
  )
  const hasTree = Boolean(raw?.root && raw.nodes?.[raw.root])
  const [modalLayer, setModalLayer] = useState<HTMLDivElement | null>(null)
  const ready = useRef(false)
  useLayoutEffect(() => {
    if (ready.current || (hasTree && !modalLayer)) return
    ready.current = true
    onReady(entry.key)
  }, [hasTree, modalLayer, onReady, entry.key])

  // A card sits below the status bar; edge-to-edge screens run under it, as on the canvas.
  const top = entry.card ? 0 : isEdgeToEdge(screen) ? 0 : insets.top
  const layerInsets = entry.card ? { top: 0, bottom: insets.bottom } : insets
  const ref = useCallback((el: HTMLDivElement | null) => layerRef(entry.key, el), [layerRef, entry.key])

  return (
    <div
      ref={ref}
      className={`preview-layer ${entry.card ? 'is-card' : ''}`}
      style={{
        background: screen?.background ?? pack.tokens.color.surface,
        ...(entry.card ? { top: insets.top + CARD_GAP, borderRadius: `${CARD_RADIUS}px ${CARD_RADIUS}px 0 0` } : {}),
        ...style,
      }}
    >
      {screen && hasTree && (
        <>
          <div className="tree-content" style={{ top, bottom: insets.bottom }}>
            <TreeView
              key={`${entry.key}@${stateName}`}
              root={raw!.root!}
              nodes={nodes}
              components={scene.components}
              platform={platform}
              orientation={orientation}
              fidelity={fidelity}
              modalLayer={modalLayer}
              insets={layerInsets}
              frameWidth={width}
              selectedId={null}
              onSelect={noop}
              onContextMenu={noop}
            />
          </div>
          <div ref={setModalLayer} className="tree-modal-layer" />
        </>
      )}
      {screen && !hasTree && (
        // Older screens without a tree: absolute elements at the design's size, scaled to the phone's width.
        <div
          className="preview-legacy"
          style={{ width: screen.width, height: screen.height, transform: `scale(${width / screen.width})` }}
        >
          {elementsForOrientation(screen).map((el) => (
            <ElementView key={el.id} element={el} selected={false} onSelect={noop} onContextMenu={noop} />
          ))}
        </div>
      )}
    </div>
  )
}

/** The parts of two layers a plan moves: whole screens, or only the arriving sheet / dialog and its scrim. */
function partsFor(plan: TransitionPlan, dir: 'forward' | 'back', top: HTMLElement | undefined, under: HTMLElement | undefined): Part[] {
  if (!top) return []
  if (plan.modalOnly) {
    const content = [...top.querySelectorAll('.tree-modal > .tn')]
    const scrims = [...top.querySelectorAll('.tree-modal')]
    const scrim = plan.scrim ?? []
    const scrimFrames = dir === 'forward' ? scrim : scrim.map((f) => ('offset' in f ? { ...f, offset: 1 - (f.offset as number) } : f))
    return [
      ...content.map((el) => ({ el, frames: dir === 'forward' ? plan.enter : plan.back.leave })),
      ...scrims.map((el) => ({ el, frames: scrimFrames })),
    ]
  }
  const parts: Part[] = [{ el: top, frames: dir === 'forward' ? plan.enter : plan.back.leave }]
  if (under) parts.push({ el: under, frames: dir === 'forward' ? plan.exit : plan.back.reveal })
  return parts
}

function Preview({ projects }: { projects: ReturnType<typeof useProjects> }) {
  const { activeProject, activeId } = projects
  const { scene, loading, error } = useScene(activeId)
  const { pack, fontFamily } = useDesignSystem()
  const { probe, insets } = useSafeArea()
  const vp = useViewport()
  const reducedMotion = useReducedMotion()

  const platforms: TargetPlatform[] = activeProject?.platforms ?? ['mobile']
  const platform: TargetPlatform = platforms.includes('mobile') ? 'mobile' : (activeProject?.activePlatform ?? platforms[0] ?? 'mobile')
  const fidelity = activeProject?.fidelity === 'wireframe' ? 'wireframe' : 'hifi'
  const orientation = vp.width > vp.height ? 'landscape' : 'portrait'

  // ---- Navigation stack, mirrored in the browser history -------------------------------------
  const nextKey = useRef(1)
  const [stack, setStack] = useState<Entry[]>(() => {
    const h = window.history.state
    if (isHistoryState(h)) {
      // Reloaded: the screens below are gone, so a card opens as a full screen.
      nextKey.current = h.entry.key + 1
      return [{ ...h.entry, card: false }]
    }
    const { screen, state } = readParams()
    return [{ key: 0, index: 0, screen, state, intent: 'none', card: false }]
  })
  const topEntry = stack[stack.length - 1]!
  useEffect(() => {
    if (!isHistoryState(window.history.state)) window.history.replaceState({ layr: 1, entry: stack[0] } satisfies HistoryState, '')
    // Once: the entry the page opened on.
  }, [])

  const screenId = topEntry.screen ?? (loading ? undefined : firstScreenId(scene))
  const raw = scene.screens.find((s) => s.id === screenId)
  // The first screen is known once the scene loads.
  useEffect(() => {
    if (topEntry.screen || !screenId) return
    setStack((s) => s.map((e, i) => (i === s.length - 1 ? { ...e, screen: screenId } : e)))
  }, [topEntry.screen, screenId])

  // ---- Motion platform: the phone's OS, else the screen's device; overridable in the menu ----
  const [motionChoice, setMotionChoice] = useState<MotionChoice>(readMotionChoice)
  const autoMotion: MotionPlatform = DEVICE_OS ?? motionPlatformForDevice(raw?.deviceId)
  const motion: MotionPlatform = motionChoice === 'auto' ? autoMotion : motionChoice
  const pickMotion = (m: MotionChoice) => {
    setMotionChoice(m)
    try {
      if (m === 'auto') localStorage.removeItem(MOTION_KEY)
      else localStorage.setItem(MOTION_KEY, m)
    } catch {
      // private mode: kept for this session
    }
  }
  const planFor = useCallback(
    (intent: TransitionIntent) => planTransition(motion, intent, { safeTop: insets.top, reducedMotion }),
    [motion, insets.top, reducedMotion],
  )

  // ---- Layers and their animations ------------------------------------------------------------
  const layers = useRef(new Map<number, HTMLDivElement>())
  const layerRef = useCallback((key: number, el: HTMLDivElement | null) => {
    if (el) layers.current.set(key, el)
    else layers.current.delete(key)
  }, [])
  const [anim, setAnim] = useState<Anim | null>(null)
  const animRef = useRef<Anim | null>(null)
  animRef.current = anim
  const run = useRef<Run | null>(null)
  const scrub = useRef<Scrub | null>(null)
  const stackRef = useRef(stack)
  stackRef.current = stack
  const animId = useRef(0)

  const finish = useCallback((a: Anim, r: Run, then: () => void) => {
    run.current = r
    void r.finished.then(() => {
      if (animRef.current?.id === a.id) then()
    })
  }, [])

  // Forward: starts once the arriving layer (and its sheet or dialog) is in the DOM.
  const onReady = useCallback(
    (key: number) => {
      const a = animRef.current
      const s = stackRef.current
      const top = s[s.length - 1]
      if (!a || a.kind !== 'forward' || top?.key !== key) return
      const under = s[s.length - 2]
      const r = play(partsFor(a.plan, 'forward', layers.current.get(key), under ? layers.current.get(under.key) : undefined), a.plan.timing)
      finish(a, r, () => setAnim(null))
    },
    [finish],
  )

  // Back and gestures start as soon as the revealed layer is mounted. Every animation is dropped
  // after the commit that replaces it, so layers never flash between their animated and resting look.
  useLayoutEffect(() => {
    if (!anim) return
    const s = stackRef.current
    const top = s[s.length - 1]!
    const under = s[s.length - 2]
    const topEl = layers.current.get(top.key)
    const underEl = under ? layers.current.get(under.key) : undefined
    if (anim.kind === 'back') {
      const r = play(partsFor(anim.plan, 'back', topEl, underEl), anim.plan.back.timing)
      finish(anim, r, () => {
        setStack((st) => st.slice(0, -1))
        setAnim(null)
      })
    } else if (anim.kind === 'gesture') {
      scrub.current = new Scrub(partsFor(anim.plan, 'back', topEl, underEl), anim.plan.back.timing, anim.plan.gestureRange ?? 1)
    }
    return () => {
      run.current?.dispose()
      run.current = null
      scrub.current?.dispose()
      scrub.current = null
    }
  }, [anim, finish])

  const go = useCallback(
    (screen: string, state = DEFAULT_STATE, intent: TransitionIntent = 'none') => {
      if (animRef.current) return
      const top = stackRef.current[stackRef.current.length - 1]!
      const plan = planFor(intent)
      const entry: Entry = { key: nextKey.current++, index: top.index + 1, screen, state, intent, card: plan.card === true }
      window.history.pushState({ layr: 1, entry } satisfies HistoryState, '', urlFor(screen, state))
      setStack((s) => [...s, entry])
      setAnim(intent === 'none' ? null : { id: ++animId.current, kind: 'forward', plan })
    },
    [planFor],
  )

  // Browser back / forward (and our own back taps, which go through history.back()).
  const gestureDone = useRef(false)
  const safariSwipe = useRef(0)
  useEffect(() => {
    if (!SAFARI_OWNS_EDGE) return
    const on = (e: TouchEvent) => {
      if ((e.touches[0]?.clientX ?? EDGE) < EDGE) safariSwipe.current = Date.now()
    }
    window.addEventListener('touchstart', on, { passive: true })
    return () => window.removeEventListener('touchstart', on)
  }, [])
  useEffect(() => {
    const on = (e: PopStateEvent) => {
      const s = stackRef.current
      const top = s[s.length - 1]!
      const h = isHistoryState(e.state) ? e.state.entry : null
      const instant = gestureDone.current || Date.now() - safariSwipe.current < 1500 || animRef.current !== null
      gestureDone.current = false
      if (!h) {
        const { screen, state } = readParams()
        setStack([{ key: nextKey.current++, index: 0, screen, state, intent: 'none', card: false }])
        setAnim(null)
        return
      }
      const at = s.findIndex((x) => x.index === h.index && x.key === h.key)
      if (h.index < top.index && at === s.length - 2 && !instant) {
        const plan = planFor(top.intent)
        if (plan.intent !== 'none') {
          setAnim({ id: ++animId.current, kind: 'back', plan })
          return
        }
      }
      if (at >= 0) {
        setStack(s.slice(0, at + 1))
        setAnim(null)
      } else if (h.index === top.index + 1) {
        // Forward again: replay how it arrived.
        nextKey.current = Math.max(nextKey.current, h.key + 1)
        setStack([...s, h])
        setAnim(h.intent === 'none' || instant ? null : { id: ++animId.current, kind: 'forward', plan: planFor(h.intent) })
      } else {
        nextKey.current = Math.max(nextKey.current, h.key + 1)
        setStack([{ ...h, card: false }])
        setAnim(null)
      }
    }
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [planFor])

  // ---- Page chrome ------------------------------------------------------------------------------
  // Fill the screen, let the page extend under the notch, and colour the browser bars to match.
  useEffect(() => {
    setMeta('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover')
    setMeta('apple-mobile-web-app-capable', 'yes')
    setMeta('mobile-web-app-capable', 'yes')
    document.documentElement.classList.add('is-device-preview')
    return () => document.documentElement.classList.remove('is-device-preview')
  }, [])
  // iOS status bar style: the server writes it into the page (src/preview/status-bar.ts). From the
  // Home Screen it's fixed for the session; in a Safari tab keep it on the current screen, so
  // Add to Home Screen picks the right one for the screen it's added from.
  useEffect(() => {
    if (STANDALONE || loading || !scene.screens.length) return
    setMeta('apple-mobile-web-app-status-bar-style', iosBarStyleFor(scene, screenId))
  }, [loading, scene, screenId])
  const screen: MobileScreen | undefined = useMemo(() => (raw ? projectScreen(raw, platform) : undefined), [raw, platform])
  const background = screen?.background ?? pack.tokens.color.surface
  useEffect(() => {
    setMeta('theme-color', background)
    document.title = raw ? `${raw.name} · Layr preview` : 'Layr preview'
  }, [background, raw])

  const [menuOpen, setMenuOpen] = useState(false)
  // Taps on nodes with a tap action navigate, as in the prototype, with the action's transition.
  const onClickCapture = (e: ReactMouseEvent) => {
    if (menuOpen) return
    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-nav], [data-back]')
    if (!hit) return
    e.preventDefault()
    e.stopPropagation()
    const to = hit.dataset.nav
    if (to) {
      const target = scene.screens.find((s) => s.id === to)
      if (target) go(to, DEFAULT_STATE, transitionFor(hit.dataset.transition, target, motion))
    } else if (stackRef.current.length > 1 && !animRef.current) window.history.back()
  }

  // Long-press anywhere opens the menu (screens, states, journeys).
  const press = useRef<{ x: number; y: number; timer: number } | null>(null)
  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
  }
  const onPointerDown = (e: ReactPointerEvent) => {
    if (menuOpen) return
    cancelPress()
    press.current = {
      x: e.clientX,
      y: e.clientY,
      timer: window.setTimeout(() => {
        press.current = null
        setMenuOpen(true)
        navigator.vibrate?.(10)
      }, LONG_PRESS_MS),
    }
  }
  const onPointerMove = (e: ReactPointerEvent) => {
    const p = press.current
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) cancelPress()
  }

  // ---- Back gestures -------------------------------------------------------------------------
  const topPlan = stack.length > 1 ? planFor(topEntry.intent) : null
  const [sheetTop, setSheetTop] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (anim) return
    if (topPlan?.modalOnly !== 'sheet') {
      setSheetTop(null)
      return
    }
    const el = layers.current.get(topEntry.key)?.querySelector('.tree-modal.is-sheet > .tn')
    setSheetTop(el ? el.getBoundingClientRect().top : null)
  }, [anim, topPlan?.modalOnly, topEntry.key, vp.width, vp.height])

  type Strip = { id: string; style: CSSProperties; axis: 'x' | 'y'; sign: 1 | -1; size: number }
  const strips: Strip[] = []
  // Kept while a gesture plays, so the strip still gets the finger's moves and release.
  if (topPlan && (!anim || anim.kind === 'gesture') && !menuOpen) {
    const g = topPlan.gesture
    if (g === 'edge-swipe' && !SAFARI_OWNS_EDGE) {
      strips.push({ id: 'left', style: { left: 0, top: 0, bottom: 0, width: EDGE }, axis: 'x', sign: 1, size: vp.width })
    } else if (g === 'predictive') {
      strips.push({ id: 'left', style: { left: 0, top: 0, bottom: 0, width: EDGE }, axis: 'x', sign: 1, size: vp.width / 2 })
      strips.push({ id: 'right', style: { right: 0, top: 0, bottom: 0, width: EDGE }, axis: 'x', sign: -1, size: vp.width / 2 })
    } else if (g === 'drag-down') {
      const top = topPlan.card ? insets.top + CARD_GAP : sheetTop
      if (top !== null) {
        strips.push({ id: 'grab', style: { left: 0, right: 0, top, height: GRAB }, axis: 'y', sign: 1, size: vp.height - top })
      }
    }
  }
  const drag = useRef<{ strip: Strip; x: number; y: number; started: boolean; p: number; v: number; t: number } | null>(null)
  const onStripDown = (strip: Strip) => (e: ReactPointerEvent) => {
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { strip, x: e.clientX, y: e.clientY, started: false, p: 0, v: 0, t: e.timeStamp }
  }
  const onStripMove = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const delta = (d.strip.axis === 'x' ? e.clientX - d.x : e.clientY - d.y) * d.strip.sign
    if (!d.started) {
      if (Math.abs(delta) < 6) return
      d.started = true
      if (topPlan) setAnim({ id: ++animId.current, kind: 'gesture', plan: topPlan })
    }
    const p = Math.max(0, Math.min(1, delta / d.strip.size))
    const dt = Math.max(1, e.timeStamp - d.t)
    d.v = (p - d.p) / dt
    d.p = p
    d.t = e.timeStamp
    scrub.current?.set(p)
  }
  const onStripUp = (e: ReactPointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.started) {
      // A tap on the strip: pass it to whatever is under it.
      const strip = e.currentTarget as HTMLElement
      strip.style.pointerEvents = 'none'
      const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
      strip.style.pointerEvents = ''
      under?.click()
      return
    }
    const a = animRef.current
    const sc = scrub.current
    if (!a || a.kind !== 'gesture' || !sc) {
      setAnim(null)
      return
    }
    const commit = d.p > 0.4 || d.v > 0.0015
    scrub.current = null
    const r = sc.release(commit)
    finish(a, r, () => {
      if (commit) {
        gestureDone.current = true
        window.history.back()
      } else setAnim(null)
    })
  }

  // ---- Tips --------------------------------------------------------------------------------------
  const edgeToEdge = isEdgeToEdge(screen)
  const [shownTips, setShownTips] = useState<Tip[]>([])
  const tip: Tip | null =
    !raw || menuOpen
      ? null
      : edgeToEdge && !STANDALONE && !shownTips.includes('edge') && !tipSeen('edge')
        ? 'edge'
        : !shownTips.includes('menu') && !tipSeen('menu')
          ? 'menu'
          : null
  useEffect(() => {
    if (!tip) return
    const id = window.setTimeout(() => {
      setShownTips((t) => [...t, tip])
      try {
        localStorage.setItem(tipKey(tip), '1')
      } catch {
        // private mode: shown again next time
      }
    }, 3500)
    return () => window.clearTimeout(id)
  }, [tip])
  const device = screen ? getDevice(screen.deviceId) : undefined
  const hasTree = Boolean(raw?.root && raw.nodes?.[raw.root])

  const message = error
    ? `Can't reach Layr: ${error}`
    : loading || !activeId
      ? 'Loading…'
      : !scene.screens.length
        ? 'This project has no screens yet.'
        : !raw
          ? `Screen “${screenId}” isn't in this project any more.`
          : !hasTree && !screen?.elements.length
            ? 'This screen is empty. Ask your agent to design it.'
            : null

  // The layers drawn: the top screen, the one under it while a transition plays, and the screen
  // behind a card (with that look at rest).
  let from = anim ? stack.length - 2 : stack.length - 1
  if (from > 0 && stack[from]!.card) from -= 1
  const drawn = stack.slice(Math.max(0, from))

  const frame = (
    <div
      className={`preview-frame ${fidelity === 'wireframe' ? 'is-sketch' : ''} motion-${motion}`}
      data-design-system={pack.id}
      style={{ fontFamily }}
      onClickCapture={onClickCapture}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(e) => e.preventDefault()}
    >
      {!message &&
        drawn.map((entry) => {
          const i = stack.indexOf(entry)
          const behindCard = Boolean(stack[i + 1]?.card)
          return (
            <ScreenLayer
              key={entry.key}
              entry={{ ...entry, screen: entry.screen ?? screenId ?? null }}
              scene={scene}
              platform={platform}
              orientation={orientation}
              fidelity={fidelity}
              insets={insets}
              width={vp.width}
              layerRef={layerRef}
              onReady={onReady}
              style={behindCard ? { ...(cardBehind(insets.top) as CSSProperties), transformOrigin: 'center top' } : undefined}
            />
          )
        })}
      {strips.map((s) => (
        <div
          key={s.id}
          className="preview-gesture-strip"
          style={s.style}
          onPointerDown={onStripDown(s)}
          onPointerMove={onStripMove}
          onPointerUp={onStripUp}
          onPointerCancel={onStripUp}
        />
      ))}
      {message && <div className="preview-message">{message}</div>}
    </div>
  )

  return (
    <>
      <div ref={probe} className="preview-safe-probe" aria-hidden />
      <SketchPackOverride active={fidelity === 'wireframe'}>{frame}</SketchPackOverride>
      {tip && (
        <div key={tip} className="preview-hint" role="status" style={{ top: insets.top + 12 }}>
          {TIPS[tip]}
        </div>
      )}
      {menuOpen && (
        <PreviewMenu
          scene={scene}
          screenId={raw?.id}
          stateName={raw?.states?.some((s) => s.name === topEntry.state) ? topEntry.state : DEFAULT_STATE}
          designSize={device && screen ? `${device.name} ${screen.width}×${screen.height}` : undefined}
          viewport={`${vp.width}×${vp.height}`}
          sizeMismatch={Boolean(
            screen && orientation === 'portrait' && platform === 'mobile' && Math.abs(screen.width - vp.width) > 8,
          )}
          motionChoice={motionChoice}
          autoMotion={autoMotion}
          reducedMotion={reducedMotion}
          onMotion={pickMotion}
          onPick={(id, state) => {
            setMenuOpen(false)
            go(id, state)
          }}
          onClose={() => setMenuOpen(false)}
        />
      )}
    </>
  )
}

const MOTION_LABEL: Record<MotionPlatform, string> = { ios: 'iOS', android: 'Android', web: 'Web' }

function PreviewMenu({
  scene,
  screenId,
  stateName,
  designSize,
  viewport,
  sizeMismatch,
  motionChoice,
  autoMotion,
  reducedMotion,
  onMotion,
  onPick,
  onClose,
}: {
  scene: Scene
  screenId?: string
  stateName: string
  designSize?: string
  viewport: string
  sizeMismatch: boolean
  motionChoice: MotionChoice
  autoMotion: MotionPlatform
  reducedMotion: boolean
  onMotion: (m: MotionChoice) => void
  onPick: (screenId: string, state?: string) => void
  onClose: () => void
}) {
  const current = scene.screens.find((s) => s.id === screenId)
  const states = current?.states ?? []
  return (
    <div className="preview-menu-scrim" onClick={onClose}>
      <div className="preview-menu" role="dialog" aria-label="Preview menu" onClick={(e) => e.stopPropagation()}>
        <div className="preview-menu-grip" aria-hidden />
        {current && (
          <section>
            <h2>{current.name}</h2>
            <p className="preview-menu-meta">
              {designSize ? `Designed for ${designSize}` : ''} · this screen {viewport}
              {sizeMismatch && <span className="preview-menu-warn"> · different width, check nothing is cramped</span>}
            </p>
            {states.length > 0 && (
              <div className="preview-menu-chips">
                {[DEFAULT_STATE, ...states.map((s) => s.name)].map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={name === stateName ? 'is-on' : ''}
                    onClick={() => onPick(current.id, name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}
        <section>
          <h3>Motion</h3>
          <div className="preview-menu-chips">
            {(['auto', ...MOTION_PLATFORMS] as MotionChoice[]).map((m) => (
              <button key={m} type="button" className={m === motionChoice ? 'is-on' : ''} onClick={() => onMotion(m)}>
                {m === 'auto' ? `Auto (${MOTION_LABEL[autoMotion]})` : MOTION_LABEL[m]}
              </button>
            ))}
          </div>
          {reducedMotion && <p className="preview-menu-meta">Reduce Motion is on: transitions crossfade.</p>}
        </section>
        {(scene.journeys?.length ?? 0) > 0 && (
          <section>
            <h3>Journeys</h3>
            {scene.journeys!.map((j) => (
              <button key={j.id} type="button" className="preview-menu-row" disabled={!j.steps.length} onClick={() => j.steps[0] && onPick(j.steps[0])}>
                <span>{j.name}</span>
                <span className="preview-menu-muted">{j.steps.length} steps ▸</span>
              </button>
            ))}
          </section>
        )}
        {scene.pages.map((page) => {
          const screens = scene.screens.filter((s) => s.pageId === page.id)
          if (!screens.length) return null
          return (
            <section key={page.id}>
              <h3>{scene.pages.length > 1 ? page.name : 'Screens'}</h3>
              {screens.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`preview-menu-row ${s.id === screenId ? 'is-on' : ''}`}
                  onClick={() => onPick(s.id)}
                >
                  <span>{s.name}</span>
                  {s.states?.length ? <span className="preview-menu-muted">{s.states.length} states</span> : null}
                </button>
              ))}
            </section>
          )
        })}
        <button type="button" className="preview-menu-close" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

export default function PreviewApp() {
  const projects = useProjects()
  const { activeProject } = projects
  return (
    <DesignSystemProvider projectId={activeProject?.id} theme={activeProject?.theme} onThemeChange={noop}>
      <Preview projects={projects} />
    </DesignSystemProvider>
  )
}
