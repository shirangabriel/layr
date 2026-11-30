/**
 * Scene v2 renderer: draws a screen's layout tree with CSS flex/grid.
 * No coordinates: the browser lays it out.
 *
 * Fidelity picks the renderer: `hifi` draws through the active design-system
 * pack (hifi.tsx); `wireframe` draws rough sketches (sketch.tsx). Same JSON.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { useDesignSystem } from '../../design-system/DesignSystemContext'
import type { Fidelity, TargetPlatform } from '../../projects/types'
import { resolveNode } from '../../scene/tree/ops'
import { FIELD_LIKE, MODALS, type NodeMap } from '../../scene/tree/types'
import { expandInstances, type ComponentDef } from '../../scene/tree/components'
import { renderHifi } from './hifi'
import { gridFor } from '../../scene/grid'
import { interactionStyle, nodeStyle, placement, type Ctx, type ParentKind } from './shared'
import { renderSketch } from './sketch'
import { SKETCH_INK } from './sketch-tokens'

interface Props {
  root: string
  nodes: NodeMap
  /** Project components; Instance nodes are drawn as their component's tree. */
  components?: ComponentDef[]
  platform: TargetPlatform
  orientation: 'portrait' | 'landscape'
  fidelity: Fidelity
  /** Artboard width, for the default grid columns. */
  frameWidth: number
  selectedId: string | null
  onSelect: (nodeId: string) => void
  onContextMenu: (nodeId: string, clientX: number, clientY: number) => void
  /** Full-length view: content keeps its full height and scroll regions expand. */
  fullLength?: boolean
}

export function TreeView({
  root,
  nodes: screenNodes,
  components,
  platform,
  orientation,
  fidelity,
  frameWidth,
  selectedId,
  onSelect,
  onContextMenu,
  fullLength = false,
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
    fullLength,
  }
  const renderComponent = sketch ? renderSketch : renderHifi
  // Instances drawn as their component; a click inside one selects the instance.
  const { nodes, owner } = useMemo(
    () => expandInstances(root, screenNodes, components, platform, orientation),
    [root, screenNodes, components, platform, orientation],
  )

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

  // Sheets and dialogs open over the screen: drawn in a layer above the content, with a scrim.
  const modals: ReactNode[] = []
  const render = (id: string, parent: ParentKind, inScroll = false): ReactNode => {
    const raw = nodes[id]
    if (!raw) return null
    const n = resolveNode(raw, platform, orientation)
    if (n.hidden) return null
    const selectable = owner[id] ?? id
    const scrolls = n.component === 'Stack' && !!n.scroll && !fullLength
    const frame = (content: ReactNode, style: CSSProperties = {}, extraClass = '') => (
      <div
        key={id}
        data-el-id={owner[id] ? undefined : id}
        data-in-instance={owner[id]}
        data-nav={n.action?.type === 'navigate' ? n.action.to : undefined}
        data-back={n.action?.type === 'back' ? '' : undefined}
        data-component={n.component}
        className={`tn tn-${n.component} ${extraClass} ${selectedId === id ? 'tn-selected' : ''}`}
        style={{
          // In a scroll region, items keep their size and the region scrolls (a child whose
          // min-height resolves to 0, like an overflow-hidden map or button, would collapse).
          ...(inScroll ? { flexShrink: 0 } : {}),
          ...style,
          ...nodeStyle(n.style, ctx),
          ...interactionStyle(n, ctx, FIELD_LIKE.has(n.component)),
          ...placement(n.layout, parent, ctx),
          // `scroll` wins over `layout.grow`: a growing scroll region would grow past the
          // frame instead of scrolling, pushing pinned bars off the screen.
          ...(scrolls && n.layout?.grow && parent !== 'row' ? { flex: '1 1 0' } : {}),
        }}
        onClick={(e: MouseEvent) => {
          e.stopPropagation()
          onSelect(selectable)
        }}
        onContextMenu={(e: MouseEvent) => {
          e.preventDefault()
          e.stopPropagation()
          onSelect(selectable)
          onContextMenu(selectable, e.clientX, e.clientY)
        }}
      >
        {content}
      </div>
    )
    const kids = (kind: ParentKind, divider?: (key: string) => ReactNode) =>
      (n.children ?? []).flatMap((c, i) =>
        divider && i > 0 ? [divider(`${c}-div`), render(c, kind, scrolls)] : [render(c, kind, scrolls)],
      )
    const drawn = renderComponent(n, ctx, frame, kids, parent)
    if (!MODALS.has(n.component)) return drawn
    const sheet = n.component === 'BottomSheet'
    modals.push(
      <div
        key={`modal-${id}`}
        className="tree-modal"
        style={{
          justifyContent: sheet ? 'flex-end' : 'center',
          alignItems: sheet ? 'stretch' : 'center',
          padding: sheet ? 0 : 24,
          background: n.scrim === false ? 'transparent' : sketch ? 'rgba(43, 42, 39, 0.12)' : 'rgba(0, 0, 0, 0.32)',
          // Outside .tree-root, so set what it would inherit from there.
          color: sketch ? SKETCH_INK : t.color.onSurface,
          fontFamily,
        }}
      >
        {drawn}
      </div>,
    )
    return null
  }
  const content = render(root, 'column')

  return (
    <>
      <div
        ref={scrollRef}
        className={`tree-root ${sketch ? 'is-sketch' : ''}`}
        style={{ color: sketch ? SKETCH_INK : t.color.onSurface, fontFamily }}
        onScroll={measure}
      >
        {content}
      </div>
      {modals}
      {hidden > 0 && (
        <div className="tree-overflow" aria-hidden>
          <span>↓ {hidden}px more · select the screen and scroll</span>
        </div>
      )}
    </>
  )
}
