import { ElementView } from '../elements/ElementView'
import { useDesignSystem } from '../design-system/DesignSystemContext'
import { reflowScreensHorizontally } from '../scene/layout'
import {
  elementsForOrientation,
  screenShowsStatusBar,
} from '../scene/orientation-layout'
import type { SceneMutation } from '../scene/mutations'
import {
  frameForOrientation,
  screenOrientation,
  type MobileScreen as MobileScreenData,
  type Scene,
  type ScreenOrientation,
  type Selection,
} from '../scene/types'
import { DeviceStatusBar } from './DeviceStatusBar'

interface Props {
  screen: MobileScreenData
  scene: Scene
  selection: Selection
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
  onSelectScreen,
  onSelectElement,
  onScreenContextMenu,
  onElementContextMenu,
  mutate,
}: Props) {
  const { pack, fontFamily } = useDesignSystem()
  const screenSelected =
    selection?.kind === 'screen' && selection.screenId === screen.id
  const elementOnScreen =
    selection?.kind === 'element' && selection.screenId === screen.id
  const showChrome = screenSelected || elementOnScreen
  const selectedElementId = elementOnScreen ? selection.elementId : null
  const orientation = screenOrientation(screen)
  const showStatusBar = screenShowsStatusBar(screen)
  const visibleElements = elementsForOrientation(screen)
  const surface = pack.tokens.color.surface
  const statusLight = isDarkHex(screen.background) || isDarkHex(surface)

  const setOrientation = (next: ScreenOrientation) => {
    if (next === orientation) return
    const frame = frameForOrientation(next)

    const resized = scene.screens.map((s) =>
      s.id === screen.id
        ? {
            ...s,
            orientation: next,
            width: frame.width,
            height: frame.height,
          }
        : s,
    )
    const laidOut = reflowScreensHorizontally(resized)

    const mutations: SceneMutation[] = laidOut.flatMap((s) => {
      const prev = scene.screens.find((p) => p.id === s.id)
      if (!prev) return []
      const props: Partial<MobileScreenData> = {}
      if (s.x !== prev.x) props.x = s.x
      if (s.width !== prev.width) props.width = s.width
      if (s.height !== prev.height) props.height = s.height
      if (s.orientation !== prev.orientation) props.orientation = s.orientation
      if (Object.keys(props).length === 0) return []
      return [{ op: 'updateScreen' as const, screenId: s.id, props }]
    })

    if (mutations.length > 0) void mutate(mutations)
  }

  return (
    <div
      className={`mobile-screen ${screenSelected ? 'screen-selected' : ''} ${showChrome ? 'has-chrome' : ''} ${orientation === 'landscape' ? 'is-landscape' : 'is-portrait'}`}
      data-design-system={pack.id}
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
    >
      <div className="mobile-screen-label">{screen.name}</div>

      {showChrome && (
        <div
          className="mobile-screen-orient"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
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
            <span className="orient-icon orient-icon-landscape" aria-hidden />
          </button>
        </div>
      )}

      <div className="mobile-screen-body">
        {showStatusBar && <DeviceStatusBar light={statusLight} />}
        {visibleElements.map((el) => (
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
      </div>
    </div>
  )
}
