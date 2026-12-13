import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { DeviceSizePicker } from '../DeviceSizePicker'
import { ElementView } from '../elements/ElementView'
import { TreeView } from '../elements/tree/TreeView'
import { useDesignSystem } from '../design-system/DesignSystemContext'
import type { Fidelity, TargetPlatform } from '../projects/types'
import { getDevice } from '../scene/devices'
import { SCREEN_GAP, type ScreenExtent } from '../scene/layout'
import { LayoutGridOverlay } from './LayoutGridOverlay'
import {
  elementsForOrientation,
  resolveDeviceId,
  screenShowsHomeIndicator,
  screenShowsStatusBar,
} from '../scene/orientation-layout'
import {
  insertScreenAdjacent,
  type InsertSide,
} from '../scene/insert-screen'
import type { SceneMutation } from '../scene/mutations'
import { DEFAULT_STATE, applyScreenState, findState } from '../scene/tree/states'
import { resolveNode } from '../scene/tree/ops'
import type { NodeMap } from '../scene/tree/types'
import type { ComponentDef } from '../scene/tree/components'
import type { DesignTokens } from '../design-system/types'
import {
  type MobileScreen as MobileScreenData,
  type Scene,
  type ScreenOrientation,
  type Selection,
  HOME_INDICATOR_HEIGHT,
  STATUS_BAR_HEIGHT,
  screenOrientation,
} from '../scene/types'
import { DeviceHomeIndicator } from './DeviceHomeIndicator'
import { DeviceStatusBar } from './DeviceStatusBar'
import { InspectOverlay } from './InspectOverlay'

interface Props {
  screen: MobileScreenData
  /** Project components (Instance nodes). */
  components?: ComponentDef[]
  /**
   * The current scene, read only when inserting a screen beside this one. A getter rather than a
   * prop, so an edit elsewhere in the scene doesn't re-render every frame on the canvas.
   */
  getScene: () => Scene
  selection: Selection
  inspectMode: boolean
  platforms?: TargetPlatform[]
  activePlatform?: TargetPlatform
  fidelity?: Fidelity
  layoutGrid?: boolean
  /** Not part of the highlighted journey. */
  dimmed?: boolean
  onSelectScreen: (screenId: string) => void
  onSelectElement: (screenId: string, elementId: string) => void
  onScreenContextMenu: (
    screenId: string,
    clientX: number,
    clientY: number,
  ) => void
  onElementContextMenu: (
    screenId: string,
    elementId: string,
    clientX: number,
    clientY: number,
  ) => void
  mutate: (mutations: SceneMutation | SceneMutation[]) => Promise<unknown>
  /** Called after a blank screen is inserted beside this one */
  onScreenInserted?: (screenId: string) => void
  /** Draw this screen state (render stage); hides the state switcher. */
  forcedState?: string
  /** Grow the frame to fit its content (scroll regions expand) instead of the device height. */
  fullLength?: boolean
  /** Show every screen state inline to the right of the screen (each screen can still toggle). */
  showStates?: boolean
  /** How much room the screen takes on the canvas (frame plus inline states), for reflow. */
  onExtent?: (screenId: string, extent: ScreenExtent) => void
  feedbackPreview?: { state: string }
  renderFeedback?: (screenId: string, state: string, layout: string, fullLength: boolean) => ReactNode
}

/**
 * Sheets and dialogs are drawn here, over the whole frame (status bar and home indicator
 * included), not in the content box between the device bars.
 */
function WithModalLayer({ children }: { children: (layer: HTMLElement | null) => ReactNode }) {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null)
  return (
    <>
      {children(layer)}
      <div ref={setLayer} className="tree-modal-layer" />
    </>
  )
}

/** Surface of an open BottomSheet (it runs under the home indicator), or undefined. */
function openSheetSurface(
  root: string | undefined,
  nodes: NodeMap | undefined,
  platform: TargetPlatform,
  orientation: ScreenOrientation,
  t: DesignTokens,
): string | undefined {
  if (!root || !nodes) return undefined
  const stack = [root]
  while (stack.length) {
    const raw = nodes[stack.pop()!]
    if (!raw) continue
    const n = resolveNode(raw, platform, orientation)
    if (n.hidden) continue
    if (n.component === 'BottomSheet') {
      const role = n.style?.background
      const roleColor = typeof role === 'string' ? (t.color as unknown as Record<string, unknown>)[role] ?? t.color.custom?.[role]?.color : undefined
      return typeof roleColor === 'string' ? roleColor : t.color.surfaceContainerLow
    }
    stack.push(...(n.children ?? []))
  }
  return undefined
}

function isDarkHex(hex?: string): boolean {
  if (!hex || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return false
  const raw =
    hex.length === 4
      ? hex
          .slice(1)
          .split('')
          .map((c) => c + c)
          .join('')
      : hex.slice(1)
  const n = Number.parseInt(raw, 16)
  const r = (n >> 16) & 0xff
  const g = (n >> 8) & 0xff
  const b = n & 0xff
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.45
}

/**
 * Memoized: panning and zooming re-render the canvas, and with states side by side every frame
 * draws several trees, so frames only re-render when their own props change.
 */
export const MobileScreen = memo(function MobileScreen({
  screen,
  components,
  getScene,
  selection,
  inspectMode,
  platforms = ['mobile'],
  activePlatform = 'mobile',
  fidelity = 'hifi',
  layoutGrid = false,
  dimmed = false,
  onSelectScreen,
  onSelectElement,
  onScreenContextMenu,
  onElementContextMenu,
  mutate,
  onScreenInserted,
  forcedState,
  fullLength = false,
  showStates = false,
  onExtent,
  feedbackPreview,
  renderFeedback,
}: Props) {
  const { pack, fontFamily } = useDesignSystem()
  const [bodyEl, setBodyEl] = useState<HTMLElement | null>(null)
  const [inspectHoverId, setInspectHoverId] = useState<string | null>(null)
  const screenSelected =
    selection?.kind === 'screen' && selection.screenId === screen.id
  const elementOnScreen =
    selection?.kind === 'element' && selection.screenId === screen.id
  const showChrome = screenSelected || elementOnScreen
  const selectedElementId = elementOnScreen ? selection.elementId : null
  const orientation = screenOrientation(screen)
  const deviceId = resolveDeviceId(screen)
  const device = getDevice(deviceId)
  const showStatusBar = screenShowsStatusBar(screen)
  const showHomeIndicator = screenShowsHomeIndicator(screen)
  const visibleElements = elementsForOrientation(screen)
  const surface = pack.tokens.color.surface
  const statusLight = isDarkHex(screen.background) || isDarkHex(surface)
  const hasTree = Boolean(screen.root && screen.nodes?.[screen.root])
  const isEmpty = !hasTree && screen.elements.length === 0
  const isMobilePlatform = activePlatform === 'mobile'
  const statusPlatform =
    device.platform === 'ios' || device.platform === 'android'
      ? device.platform
      : 'ios'

  // Screen states: preview one on the frame, or show every state inline to its right.
  // The canvas setting is the default; a screen's own toggle wins until the setting changes.
  const states = useMemo(() => screen.states ?? [], [screen.states])
  const [previewState, setPreviewState] = useState<string>(DEFAULT_STATE)
  const [statesToggle, setStatesToggle] = useState<{ base: boolean; on: boolean } | null>(null)
  const allStates = statesToggle && statesToggle.base === showStates ? statesToggle.on : showStates
  const inlineStates = hasTree && allStates && !forcedState && states.length > 0
  const [previousFeedbackPreview, setPreviousFeedbackPreview] = useState(feedbackPreview)
  if (previousFeedbackPreview !== feedbackPreview) {
    setPreviousFeedbackPreview(feedbackPreview)
    if (feedbackPreview && !inlineStates) setPreviewState(feedbackPreview.state)
  }
  const shownState =
    forcedState ?? (!inlineStates && states.some((x) => x.name === previewState) ? previewState : DEFAULT_STATE)
  const nodesIn = useCallback(
    (name: string) => (screen.nodes ? applyScreenState(screen.nodes, findState(states, name)) : {}),
    [screen.nodes, states],
  )
  const shownNodes = useMemo(() => nodesIn(shownState), [nodesIn, shownState])
  // One node map per inline state, kept between renders so the state trees can skip re-rendering.
  const inlineNodes = useMemo(
    () => (inlineStates ? new Map(states.map(({ name }) => [name, nodesIn(name)])) : null),
    [inlineStates, states, nodesIn],
  )

  const bodyCallbackRef = useCallback((node: HTMLDivElement | null) => {
    setBodyEl(node)
  }, [])

  // Report the room this screen takes (full-length frames and inline states grow it).
  const frameRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const onExtentRef = useRef(onExtent)
  useLayoutEffect(() => {
    onExtentRef.current = onExtent
  })
  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame || !onExtentRef.current) return
    const measure = () => {
      const strip = stripRef.current
      onExtentRef.current?.(screen.id, {
        width: strip ? strip.offsetLeft + strip.offsetWidth : screen.width,
        height: Math.max(frame.offsetHeight, strip?.offsetHeight ?? 0),
      })
    }
    const ro = new ResizeObserver(measure)
    ro.observe(frame)
    if (stripRef.current) ro.observe(stripRef.current)
    measure()
    return () => ro.disconnect()
  }, [screen.id, screen.width, inlineStates, fullLength])

  useEffect(() => {
    if (!inspectMode) setInspectHoverId(null)
  }, [inspectMode])

  const onInspectPointerMove = (e: ReactPointerEvent) => {
    if (!inspectMode) return
    const hit = (e.target as HTMLElement | null)?.closest?.('[data-el-id]')
    const id = hit?.getAttribute('data-el-id') ?? null
    setInspectHoverId((prev) => (prev === id ? prev : id))
  }

  const onInspectPointerLeave = () => {
    if (inspectMode) setInspectHoverId(null)
  }

  const setOrientation = (next: ScreenOrientation) => {
    if (!isMobilePlatform || next === orientation) return
    void mutate({ op: 'setOrientation', screenId: screen.id, orientation: next })
  }

  const setDevice = (nextDeviceId: string) => {
    if (nextDeviceId === deviceId) return
    void mutate({ op: 'setDevice', screenId: screen.id, deviceId: nextDeviceId })
  }

  const insertBeside = async (side: InsertSide) => {
    const current = getScene()
    const result = insertScreenAdjacent(
      // Insert on this screen's page (it may not be the active one when every page is shown).
      current.activePageId === screen.pageId ? current : { ...current, activePageId: screen.pageId },
      screen.id,
      side,
      platforms,
      activePlatform,
    )
    if (!result) return
    await mutate(result.mutations)
    onScreenInserted?.(result.screenId)
  }

  // Edge to edge: the tree starts at the top and the status bar draws over it.
  const overlay = showStatusBar && hasTree ? screen.statusBarOverlay ?? null : null
  const barsTop = showStatusBar && !overlay ? STATUS_BAR_HEIGHT : 0
  const barsBottom = showHomeIndicator ? HOME_INDICATOR_HEIGHT : 0
  const statusBarLight = overlay ? overlay === 'light' : statusLight
  // The home-indicator pill sits on an open sheet's surface, so it takes that surface's contrast.
  const indicatorLight = (nodes: NodeMap | undefined) => {
    const sheet = fidelity === 'wireframe' ? undefined : openSheetSurface(screen.root, nodes, activePlatform, orientation, pack.tokens)
    return sheet ? isDarkHex(sheet) : statusLight
  }
  // Sheets and dialogs stay clear of the bars even when the content runs under the status bar.
  const modalTop = showStatusBar ? STATUS_BAR_HEIGHT : 0
  const treeInsets = useMemo(() => ({ top: modalTop, bottom: barsBottom }), [modalTop, barsBottom])
  const screenId = screen.id
  const onSelectNode = useCallback((nodeId: string) => onSelectElement(screenId, nodeId), [onSelectElement, screenId])
  const onNodeContextMenu = useCallback(
    (nodeId: string, x: number, y: number) => onElementContextMenu(screenId, nodeId, x, y),
    [onElementContextMenu, screenId],
  )
  const treeContent = (nodes: typeof shownNodes, grid: boolean) => (
    <WithModalLayer>
    {(modalLayer) => (
    <div
      className="tree-content"
      style={
        fullLength
          ? // In flow: the frame grows with the content, never shorter than the device.
            { marginTop: barsTop, marginBottom: barsBottom, minHeight: screen.height - barsTop - barsBottom }
          : { top: barsTop, bottom: barsBottom }
      }
    >
      <TreeView
        root={screen.root!}
        nodes={nodes}
        components={components}
        platform={activePlatform}
        orientation={orientation}
        fidelity={fidelity}
        fullLength={fullLength}
        modalLayer={modalLayer}
        insets={treeInsets}
        frameWidth={screen.width}
        selectedId={selectedElementId}
        onSelect={onSelectNode}
        onContextMenu={onNodeContextMenu}
      />
      {grid && <LayoutGridOverlay width={screen.width} />}
    </div>
    )}
    </WithModalLayer>
  )

  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()
  const feedbackLayout = `${activePlatform}:${orientation}`
  const feedbackAttributes = (state: string, extended: boolean) => renderFeedback && {
    'data-feedback-frame': screen.id,
    'data-feedback-state': state,
    'data-feedback-layout': feedbackLayout,
    'data-feedback-full-length': String(extended),
  }

  return (
    <div
      ref={frameRef}
      className={`mobile-screen ${fullLength && hasTree ? 'is-full-length' : ''} ${screenSelected ? 'screen-selected' : ''} ${showChrome ? 'has-chrome' : ''} ${orientation === 'landscape' ? 'is-landscape' : 'is-portrait'} ${isEmpty ? 'is-empty' : ''} ${inspectMode ? 'is-inspecting' : ''} ${fidelity === 'wireframe' ? 'is-sketch' : ''} ${dimmed ? 'is-dimmed' : ''}`}
      data-design-system={pack.id}
      data-screen-id={screen.id}
      data-device={deviceId}
      style={{
        left: screen.x,
        top: screen.y,
        width: screen.width,
        ...(fullLength && hasTree ? { minHeight: screen.height } : { height: screen.height }),
        background: screen.background ?? pack.tokens.color.surface,
        fontFamily,
      }}
      onClick={(e) => {
        e.stopPropagation()
        onSelectScreen(screen.id)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onSelectScreen(screen.id)
        onScreenContextMenu(screen.id, e.clientX, e.clientY)
      }}
      onPointerMove={onInspectPointerMove}
      onPointerLeave={onInspectPointerLeave}
    >
      {(
        [
          ['left', 'Add screen to the left'],
          ['right', 'Add screen to the right'],
          ['above', 'Add screen above'],
          ['below', 'Add screen below'],
        ] as const
      ).map(([side, label]) => (
        <button
          key={side}
          type="button"
          className={`screen-insert screen-insert-${side}`}
          title={label}
          aria-label={label}
          onClick={(e) => {
            e.stopPropagation()
            void insertBeside(side)
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <svg
            className="screen-insert-icon"
            viewBox="0 0 16 16"
            width="14"
            height="14"
            aria-hidden
          >
            {side === 'left' && (
              <path
                fill="currentColor"
                d="M9.8 3.2a.75.75 0 0 1 0 1.06L6.06 8l3.74 3.74a.75.75 0 1 1-1.06 1.06L4.47 8.53a.75.75 0 0 1 0-1.06l3.27-3.27a.75.75 0 0 1 1.06 0z"
              />
            )}
            {side === 'right' && (
              <path
                fill="currentColor"
                d="M6.2 3.2a.75.75 0 0 1 1.06 0l3.27 3.27a.75.75 0 0 1 0 1.06L7.26 12.8a.75.75 0 1 1-1.06-1.06L9.94 8 6.2 4.26a.75.75 0 0 1 0-1.06z"
              />
            )}
            {side === 'above' && (
              <path
                fill="currentColor"
                d="M3.2 9.8a.75.75 0 0 1 0-1.06l3.27-3.27a.75.75 0 0 1 1.06 0l3.27 3.27a.75.75 0 1 1-1.06 1.06L8 6.06 4.26 9.8a.75.75 0 0 1-1.06 0z"
              />
            )}
            {side === 'below' && (
              <path
                fill="currentColor"
                d="M3.2 6.2a.75.75 0 0 1 1.06 0L8 9.94l3.74-3.74a.75.75 0 1 1 1.06 1.06L8.53 11.53a.75.75 0 0 1-1.06 0L3.2 7.26a.75.75 0 0 1 0-1.06z"
              />
            )}
          </svg>
        </button>
      ))}
      <div className="mobile-screen-label">
        {screen.name}
        <span className="mobile-screen-label-meta">
          {device.width}×{device.height}
        </span>
      </div>

      {showChrome && (
        <div
          className="mobile-screen-toolbar"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {isMobilePlatform && (
            <div
              className="mobile-screen-orient"
              role="group"
              aria-label="Orientation"
            >
              <button
                type="button"
                className={`orient-btn ${orientation === 'portrait' ? 'is-active' : ''}`}
                title="Portrait"
                aria-label="Portrait"
                aria-pressed={orientation === 'portrait'}
                onClick={() => setOrientation('portrait')}
              >
                <span className="orient-icon orient-icon-portrait" aria-hidden />
              </button>
              <button
                type="button"
                className={`orient-btn ${orientation === 'landscape' ? 'is-active' : ''}`}
                title="Landscape"
                aria-label="Landscape"
                aria-pressed={orientation === 'landscape'}
                onClick={() => setOrientation('landscape')}
              >
                <span
                  className="orient-icon orient-icon-landscape"
                  aria-hidden
                />
              </button>
            </div>
          )}

          <DeviceSizePicker
            variant="compact"
            deviceId={deviceId}
            onChange={setDevice}
            targetPlatform={activePlatform}
          />
        </div>
      )}

      <div ref={bodyCallbackRef} className="mobile-screen-body" {...feedbackAttributes(shownState, fullLength && hasTree)}>
        {showStatusBar && (
          <DeviceStatusBar platform={statusPlatform} light={statusBarLight} />
        )}
        {isEmpty && (
          <div className="mobile-screen-empty-hint" aria-hidden>
            Ask your agent to design this screen
          </div>
        )}
        {hasTree && treeContent(shownNodes, layoutGrid)}
        {!hasTree && visibleElements.map((el) => (
          <ElementView
            key={el.id}
            element={el}
            selected={selectedElementId === el.id}
            onSelect={(elementId) => onSelectElement(screen.id, elementId)}
            onContextMenu={(elementId, x, y) =>
              onElementContextMenu(screen.id, elementId, x, y)
            }
          />
        ))}
        {showHomeIndicator && (
          <DeviceHomeIndicator platform={statusPlatform} light={hasTree ? indicatorLight(shownNodes) : statusLight} />
        )}
        <InspectOverlay
          bodyEl={bodyEl}
          selectedId={selectedElementId}
          hoveredId={inspectHoverId}
          active={inspectMode}
        />
        {renderFeedback?.(screen.id, shownState, feedbackLayout, fullLength && hasTree)}
      </div>

      {hasTree && states.length > 0 && !forcedState && (
        <div className="screen-states-bar" role="group" aria-label="Screen states" onClick={stop} onPointerDown={stop}>
          {!inlineStates &&
            [DEFAULT_STATE, ...states.map((x) => x.name)].map((name) => (
              <button
                key={name}
                type="button"
                className={`screen-state-chip ${shownState === name ? 'is-active' : ''}`}
                title={states.find((x) => x.name === name)?.description ?? (name === DEFAULT_STATE ? 'The screen as designed' : name)}
                aria-pressed={shownState === name}
                onClick={() => setPreviewState(name)}
              >
                {name}
              </button>
            ))}
          <button
            type="button"
            className={`screen-state-chip screen-state-all ${allStates ? 'is-active' : ''}`}
            title={allStates ? 'Show one state at a time' : 'Show every state beside this screen'}
            aria-pressed={allStates}
            onClick={() => setStatesToggle({ base: showStates, on: !allStates })}
          >
            ⧉ side by side
          </button>
        </div>
      )}
      {inlineStates && (
        // Inline to the right, as frames in the row; the canvas reflows neighbours around them.
        <div ref={stripRef} className="screen-states-strip" style={{ left: screen.width + SCREEN_GAP, gap: SCREEN_GAP }}>
          {states.map(({ name, description }) => (
            <div key={name} className="screen-state-frame-wrap">
              <div className="screen-state-frame-label" title={description}>
                {screen.name} · {name}
              </div>
              <div
                className="screen-state-frame mobile-screen-body"
                {...feedbackAttributes(name, fullLength)}
                style={{
                  width: screen.width,
                  ...(fullLength ? { minHeight: screen.height } : { height: screen.height }),
                  background: screen.background ?? pack.tokens.color.surface,
                }}
              >
                {showStatusBar && <DeviceStatusBar platform={statusPlatform} light={statusBarLight} />}
                {treeContent(inlineNodes?.get(name) ?? {}, false)}
                {showHomeIndicator && <DeviceHomeIndicator platform={statusPlatform} light={indicatorLight(inlineNodes?.get(name))} />}
                {renderFeedback?.(screen.id, name, feedbackLayout, fullLength)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
})
