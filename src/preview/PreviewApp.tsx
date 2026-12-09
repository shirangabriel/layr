/**
 * Preview on device: one screen, full screen, at the phone's real size (`/preview?screen=<id>`).
 * Same layout tree and renderer as the canvas, without the device frame: the phone draws its own
 * status bar and home indicator, so the tree sits inside the real safe areas. Tap actions move
 * between screens (browser back works), rotating the phone shows the landscape layout, and edits
 * arrive live. Long-press anywhere for the screen list, states and journeys.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { DesignSystemProvider, useDesignSystem } from '../design-system/DesignSystemContext'
import { ElementView } from '../elements/ElementView'
import { TreeView } from '../elements/tree/TreeView'
import { SketchPackOverride } from '../elements/tree/SketchPackOverride'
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

function Preview({ projects }: { projects: ReturnType<typeof useProjects> }) {
  const { activeProject, activeId } = projects
  const { scene, loading, error } = useScene(activeId)
  const { pack, fontFamily } = useDesignSystem()
  const { probe, insets } = useSafeArea()
  const vp = useViewport()

  const [route, setRoute] = useState(readParams)
  useEffect(() => {
    const on = () => setRoute(readParams())
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  const go = useCallback((screen: string, state = DEFAULT_STATE, replace = false) => {
    const url = urlFor(screen, state)
    if (replace) window.history.replaceState(null, '', url)
    else window.history.pushState(null, '', url)
    setRoute({ screen, state })
  }, [])

  const platforms: TargetPlatform[] = activeProject?.platforms ?? ['mobile']
  const platform: TargetPlatform = platforms.includes('mobile') ? 'mobile' : (activeProject?.activePlatform ?? platforms[0] ?? 'mobile')
  const fidelity = activeProject?.fidelity === 'wireframe' ? 'wireframe' : 'hifi'
  const orientation = vp.width > vp.height ? 'landscape' : 'portrait'

  const screenId = route.screen ?? (loading ? undefined : firstScreenId(scene))
  const raw = scene.screens.find((s) => s.id === screenId)
  const screen: MobileScreen | undefined = useMemo(() => (raw ? projectScreen(raw, platform) : undefined), [raw, platform])
  const states = useMemo(() => raw?.states ?? [], [raw])
  const stateName = states.some((s) => s.name === route.state) ? route.state : DEFAULT_STATE
  const nodes = useMemo(
    () => (raw?.nodes ? applyScreenState(raw.nodes, findState(states, stateName)) : {}),
    [raw, states, stateName],
  )
  const hasTree = Boolean(raw?.root && raw.nodes?.[raw.root])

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
  const background = screen?.background ?? pack.tokens.color.surface
  useEffect(() => {
    setMeta('theme-color', background)
    document.title = raw ? `${raw.name} · Layr preview` : 'Layr preview'
  }, [background, raw])

  const [menuOpen, setMenuOpen] = useState(false)
  // Taps on nodes with a tap action navigate, as in the prototype.
  const onClickCapture = (e: ReactMouseEvent) => {
    if (menuOpen) return
    const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-nav], [data-back]')
    if (!hit) return
    e.preventDefault()
    e.stopPropagation()
    const to = hit.dataset.nav
    if (to) {
      if (scene.screens.some((s) => s.id === to)) go(to)
    } else if (window.history.length > 1) window.history.back()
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

  const [modalLayer, setModalLayer] = useState<HTMLDivElement | null>(null)
  // Edge-to-edge screens run under the phone's own status bar, as on the canvas (from the Home
  // Screen; a Safari tab keeps its own bar, and there the top inset is 0 anyway).
  const edgeToEdge = isEdgeToEdge(screen)

  // Tips, once per device so they don't keep covering the screen.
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

  const frame = (
    <div
      className={`preview-frame ${fidelity === 'wireframe' ? 'is-sketch' : ''}`}
      data-design-system={pack.id}
      style={{ background, fontFamily }}
      onClickCapture={onClickCapture}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onContextMenu={(e) => e.preventDefault()}
    >
      {screen && hasTree && !message && (
        <>
          <div className="tree-content" style={{ top: edgeToEdge ? 0 : insets.top, bottom: insets.bottom }}>
            <TreeView
              key={`${screen.id}@${stateName}`}
              root={raw!.root!}
              nodes={nodes}
              components={scene.components}
              platform={platform}
              orientation={orientation}
              fidelity={fidelity}
              modalLayer={modalLayer}
              insets={insets}
              frameWidth={vp.width}
              selectedId={null}
              onSelect={noop}
              onContextMenu={noop}
            />
          </div>
          <div ref={setModalLayer} className="tree-modal-layer" />
        </>
      )}
      {screen && !hasTree && !message && (
        // Older screens without a tree: absolute elements at the design's size, scaled to the phone's width.
        <div
          className="preview-legacy"
          style={{ width: screen.width, height: screen.height, transform: `scale(${vp.width / screen.width})` }}
        >
          {elementsForOrientation(screen).map((el) => (
            <ElementView key={el.id} element={el} selected={false} onSelect={noop} onContextMenu={noop} />
          ))}
        </div>
      )}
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
          stateName={stateName}
          designSize={device && screen ? `${device.name} ${screen.width}×${screen.height}` : undefined}
          viewport={`${vp.width}×${vp.height}`}
          sizeMismatch={Boolean(
            screen && orientation === 'portrait' && platform === 'mobile' && Math.abs(screen.width - vp.width) > 8,
          )}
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

function PreviewMenu({
  scene,
  screenId,
  stateName,
  designSize,
  viewport,
  sizeMismatch,
  onPick,
  onClose,
}: {
  scene: Scene
  screenId?: string
  stateName: string
  designSize?: string
  viewport: string
  sizeMismatch: boolean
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
