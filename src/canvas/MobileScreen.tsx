import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { DeviceSizePicker } from '../DeviceSizePicker'
import { ElementView } from '../elements/ElementView'
import { TreeView } from '../elements/tree/TreeView'
import { useDesignSystem } from '../design-system/DesignSystemContext'
import type { Fidelity, TargetPlatform } from '../projects/types'
import { getDevice } from '../scene/devices'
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
  scene: Scene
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

export function MobileScreen({
  screen,
  scene,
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

  // Screen states: preview one on the frame, or show every state side by side below it.
  const states = useMemo(() => screen.states ?? [], [screen.states])
  const [previewState, setPreviewState] = useState<string>(DEFAULT_STATE)
  const [allStates, setAllStates] = useState(false)
  const shownState = forcedState ?? (states.some((x) => x.name === previewState) ? previewState : DEFAULT_STATE)
  const nodesIn = useCallback(
    (name: string) => (screen.nodes ? applyScreenState(screen.nodes, findState(states, name)) : {}),
    [screen.nodes, states],
  )
  const shownNodes = useMemo(() => nodesIn(shownState), [nodesIn, shownState])

  const bodyCallbackRef = useCallback((node: HTMLDivElement | null) => {
    setBodyEl(node)
  }, [])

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
    const result = insertScreenAdjacent(
      scene,
      screen.id,
      side,
      platforms,
      activePlatform,
    )
    if (!result) return
    await mutate(result.mutations)
    onScreenInserted?.(result.screenId)
  }

  const treeContent = (nodes: typeof shownNodes, grid: boolean) => (
    <div
      className="tree-content"
      style={{
        top: showStatusBar ? STATUS_BAR_HEIGHT : 0,
        bottom: showHomeIndicator ? HOME_INDICATOR_HEIGHT : 0,
      }}
    >
      <TreeView
        root={screen.root!}
        nodes={nodes}
        components={scene.components}
        platform={activePlatform}
        orientation={orientation}
        fidelity={fidelity}
        frameWidth={screen.width}
        selectedId={selectedElementId}
        onSelect={(nodeId) => onSelectElement(screen.id, nodeId)}
        onContextMenu={(nodeId, x, y) =>
          onElementContextMenu(screen.id, nodeId, x, y)
        }
      />
      {grid && <LayoutGridOverlay width={screen.width} />}
    </div>
  )

  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()

  return (
    <div
      className={`mobile-screen ${screenSelected ? 'screen-selected' : ''} ${showChrome ? 'has-chrome' : ''} ${orientation === 'landscape' ? 'is-landscape' : 'is-portrait'} ${isEmpty ? 'is-empty' : ''} ${inspectMode ? 'is-inspecting' : ''} ${fidelity === 'wireframe' ? 'is-sketch' : ''} ${dimmed ? 'is-dimmed' : ''}`}
      data-design-system={pack.id}
      data-screen-id={screen.id}
      data-device={deviceId}
      style={{
        left: screen.x,
        top: screen.y,
        width: screen.width,
        height: screen.height,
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

      <div ref={bodyCallbackRef} className="mobile-screen-body">
        {showStatusBar && (
          <DeviceStatusBar platform={statusPlatform} light={statusLight} />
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
          <DeviceHomeIndicator platform={statusPlatform} light={statusLight} />
        )}
        <InspectOverlay
          bodyEl={bodyEl}
          selectedId={selectedElementId}
          hoveredId={inspectHoverId}
          active={inspectMode}
        />
      </div>

      {hasTree && states.length > 0 && !forcedState && (
        <div className="screen-states-bar" role="group" aria-label="Screen states" onClick={stop} onPointerDown={stop}>
          {[DEFAULT_STATE, ...states.map((x) => x.name)].map((name) => (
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
            title="Show every state side by side below this screen"
            aria-pressed={allStates}
            onClick={() => setAllStates((v) => !v)}
          >
            ⧉ side by side
          </button>
        </div>
      )}
      {hasTree && allStates && !forcedState && states.length > 0 && (
        <div className="screen-states-strip" style={{ top: screen.height + 84 }}>
          {[DEFAULT_STATE, ...states.map((x) => x.name)].map((name) => (
            <div key={name} className="screen-state-frame-wrap">
              <div className="screen-state-frame-label">{name}</div>
              <div
                className="screen-state-frame mobile-screen-body"
                style={{ width: screen.width, height: screen.height, background: screen.background ?? pack.tokens.color.surface }}
              >
                {showStatusBar && <DeviceStatusBar platform={statusPlatform} light={statusLight} />}
                {treeContent(nodesIn(name), false)}
                {showHomeIndicator && <DeviceHomeIndicator platform={statusPlatform} light={statusLight} />}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
