/**
 * Scene v2 renderer: draws a screen's layout tree with CSS flex/grid.
 * No coordinates: the browser lays it out.
 *
 * Fidelity picks the renderer: `hifi` draws through the active design-system
 * pack (hifi.tsx); `wireframe` draws rough sketches (sketch.tsx). Same JSON.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { useDesignSystem } from '../../design-system/DesignSystemContext'
import type { Fidelity, TargetPlatform } from '../../projects/types'
import { resolveNode } from '../../scene/tree/ops'
import type { NodeMap } from '../../scene/tree/types'
import { renderHifi } from './hifi'
import { gridFor } from '../../scene/grid'
import { placement, type Ctx, type ParentKind } from './shared'
import { renderSketch } from './sketch'
import { SKETCH_INK } from './sketch-tokens'

interface Props {
  root: string
  nodes: NodeMap
  platform: TargetPlatform
  orientation: 'portrait' | 'landscape'
  fidelity: Fidelity
  /** Artboard width, for the default grid columns. */
  frameWidth: number
  selectedId: string | null
  onSelect: (nodeId: string) => void
  onContextMenu: (nodeId: string, clientX: number, clientY: number) => void
}

export function TreeView({
  root,
  nodes,
  platform,
  orientation,
  fidelity,
  frameWidth,
  selectedId,
  onSelect,
  onContextMenu,
}: Props) {
  const { pack, fontFamily } = useDesignSystem()
  const t = pack.tokens
  const sketch = fidelity === 'wireframe'
  const ctx: Ctx = {
    sketch,
    t,
    font: fontFamily,
    wire: t.button.borderWidth > 0,
    gridColumns: gridFor(frameWidth).columns,
  }
  const renderComponent = sketch ? renderSketch : renderHifi

  // Content taller than the frame scrolls; show how much is below the fold.
  const scrollRef = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState(0)
  const measure = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    setHidden(Math.max(0, Math.round(el.scrollHeight - el.clientHeight - el.scrollTop)))
  }, [])
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    measure()
    return () => ro.disconnect()
  }, [measure, root, nodes, platform, orientation, fidelity])

  const render = (id: string, parent: ParentKind): ReactNode => {
    const raw = nodes[id]
    if (!raw) return null
    const n = resolveNode(raw, platform, orientation)
    const frame = (content: ReactNode, style: CSSProperties = {}, extraClass = '') => (
      <div
        key={id}
        data-el-id={id}
        data-component={n.component}
        className={`tn tn-${n.component} ${extraClass} ${selectedId === id ? 'tn-selected' : ''}`}
        style={{ ...style, ...placement(n.layout, parent, ctx) }}
        onClick={(e: MouseEvent) => {
          e.stopPropagation()
          onSelect(id)
        }}
        onContextMenu={(e: MouseEvent) => {
          e.preventDefault()
          e.stopPropagation()
          onSelect(id)
          onContextMenu(id, e.clientX, e.clientY)
        }}
      >
        {content}
      </div>
    )
    const kids = (kind: ParentKind, divider?: (key: string) => ReactNode) =>
      (n.children ?? []).flatMap((c, i) =>
        divider && i > 0 ? [divider(`${c}-div`), render(c, kind)] : [render(c, kind)],
      )
    return renderComponent(n, ctx, frame, kids, parent)
  }

  return (
    <>
      <div
        ref={scrollRef}
        className={`tree-root ${sketch ? 'is-sketch' : ''}`}
        style={{ color: sketch ? SKETCH_INK : t.color.onSurface, fontFamily }}
        onScroll={measure}
      >
        {render(root, 'column')}
      </div>
      {hidden > 0 && (
        <div className="tree-overflow" aria-hidden>
          <span>↓ {hidden}px more · select the screen and scroll</span>
        </div>
      )}
    </>
  )
}
