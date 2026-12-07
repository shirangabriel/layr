/**
 * Prototype flows on the canvas: an arrow from every node with a `navigate`
 * action to the screen it opens, and the active journey's path with numbered
 * steps. Drawn in world coordinates over the screens; measured from the DOM
 * so arrows start at the real button, wherever layout put it.
 */
import { useLayoutEffect, useRef, useState } from 'react'
import { journeyGaps } from '../scene/tree/lint'
import type { Journey, MobileScreen, Scene, Selection } from '../scene/types'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

interface Arrow {
  key: string
  d: string
  kind: 'link' | 'selected' | 'journey' | 'gap'
  /** Screen the arrow points to. */
  to: string
  start: { x: number; y: number }
  label?: { x: number; y: number; text: string }
}

/** Point where a line from `from` should meet box `b`, and which side it enters. */
function entry(from: { x: number; y: number }, b: Box): { x: number; y: number; side: 'l' | 'r' | 't' | 'b' } {
  const cx = b.x + b.w / 2
  const cy = b.y + b.h / 2
  const dx = cx - from.x
  const dy = cy - from.y
  if (Math.abs(dx) >= Math.abs(dy) * 0.6 || (from.y > b.y && from.y < b.y + b.h)) {
    const y = Math.min(b.y + b.h - 24, Math.max(b.y + 24, from.y))
    return dx >= 0 ? { x: b.x, y, side: 'l' } : { x: b.x + b.w, y, side: 'r' }
  }
  const x = Math.min(b.x + b.w - 24, Math.max(b.x + 24, from.x))
  return dy >= 0 ? { x, y: b.y, side: 't' } : { x, y: b.y + b.h, side: 'b' }
}

function curve(a: { x: number; y: number }, b: { x: number; y: number; side: 'l' | 'r' | 't' | 'b' }, out: 'l' | 'r'): string {
  const k = Math.max(48, Math.min(240, Math.hypot(b.x - a.x, b.y - a.y) / 2.5))
  const c1 = { x: a.x + (out === 'r' ? k : -k), y: a.y }
  const c2 =
    b.side === 'l' ? { x: b.x - k, y: b.y }
    : b.side === 'r' ? { x: b.x + k, y: b.y }
    : b.side === 't' ? { x: b.x, y: b.y - k }
    : { x: b.x, y: b.y + k }
  return `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`
}

export function FlowsLayer({
  scene,
  screens,
  selection,
  showAll,
  journey,
  scale,
  onFollow,
}: {
  scene: Scene
  /** Screens on the canvas, with their canvas positions. */
  screens: MobileScreen[]
  selection: Selection
  showAll: boolean
  journey: Journey | null
  scale: number
  /** Journey arrows are clickable: the canvas glides to the screen they point to. */
  onFollow?: (screenId: string) => void
}) {
  const ref = useRef<SVGSVGElement>(null)
  const [arrows, setArrows] = useState<Arrow[]>([])
  const [tick, setTick] = useState(0)
  // Arrows are in world coordinates, so zooming doesn't move them: read the scale from a ref rather
  // than re-measuring every arrow (a forced layout of the whole canvas) on each zoom step.
  const scaleRef = useRef(scale)
  useLayoutEffect(() => {
    scaleRef.current = scale
  })

  // Re-measure when screens resize or their content scrolls.
  useLayoutEffect(() => {
    const world = ref.current?.parentElement
    if (!world) return
    const bump = () => setTick((t) => t + 1)
    const ro = new ResizeObserver(bump)
    world.querySelectorAll('.mobile-screen').forEach((el) => ro.observe(el))
    world.addEventListener('scroll', bump, true)
    return () => {
      ro.disconnect()
      world.removeEventListener('scroll', bump, true)
    }
  }, [screens.length, scene])

  useLayoutEffect(() => {
    const svg = ref.current
    const world = svg?.parentElement
    if (!svg || !world) return
    const wr = world.getBoundingClientRect()
    const scale = scaleRef.current
    const toWorld = (r: DOMRect): Box => ({
      x: (r.left - wr.left) / scale,
      y: (r.top - wr.top) / scale,
      w: r.width / scale,
      h: r.height / scale,
    })
    const box = new Map<string, Box>()
    // Height as drawn: a full-length frame is taller than its device.
    for (const s of screens) {
      const el = world.querySelector<HTMLElement>(`.mobile-screen[data-screen-id="${CSS.escape(s.id)}"]`)
      box.set(s.id, { x: s.x, y: s.y, w: s.width, h: el?.offsetHeight ?? s.height })
    }

    const nodeBox = (screenId: string, nodeId: string): Box | null => {
      const el = world.querySelector(
        `.mobile-screen[data-screen-id="${CSS.escape(screenId)}"] [data-el-id="${CSS.escape(nodeId)}"]`,
      )
      return el ? toWorld(el.getBoundingClientRect()) : null
    }

    const selScreen = selection?.screenId
    const selNode = selection?.kind === 'element' ? selection.elementId : null
    const pairs = new Set<string>()
    journey?.steps.forEach((id, i) => {
      const next = journey.steps[i + 1]
      if (next) pairs.add(`${id}>${next}`)
    })

    const out: Arrow[] = []
    for (const s of screens) {
      const from = box.get(s.id)!
      for (const n of Object.values(s.nodes ?? {})) {
        if (n.action?.type !== 'navigate') continue
        const target = box.get(n.action.to)
        if (!target) continue
        const inJourney = pairs.has(`${s.id}>${n.action.to}`)
        const selected = selNode ? selNode === n.id && selScreen === s.id : selScreen === s.id
        if (!showAll && !selected && !inJourney) continue
        const nb = nodeBox(s.id, n.id)
        if (!nb) continue
        const goRight = target.x + target.w / 2 >= nb.x + nb.w / 2
        // Start at the node's edge, kept inside its screen (content can scroll).
        const start = {
          x: goRight ? Math.min(nb.x + nb.w, from.x + from.w) : Math.max(nb.x, from.x),
          y: Math.min(from.y + from.h - 8, Math.max(from.y + 8, nb.y + nb.h / 2)),
        }
        const end = entry(start, target)
        out.push({
          key: `${s.id}/${n.id}`,
          d: curve(start, end, goRight ? 'r' : 'l'),
          kind: inJourney ? 'journey' : selected ? 'selected' : 'link',
          to: n.action.to,
          start,
        })
      }
    }
    // Journey steps with nothing connecting them: dashed screen-to-screen arrow.
    if (journey) {
      for (const g of journeyGaps(scene, journey)) {
        const a = box.get(g.from)
        const b = box.get(g.to)
        if (!a || !b) continue
        const goRight = b.x + b.w / 2 >= a.x + a.w / 2
        const start = { x: goRight ? a.x + a.w : a.x, y: a.y + Math.min(80, a.h / 2) }
        const end = entry(start, b)
        out.push({
          key: `gap/${g.index}`,
          d: curve(start, end, goRight ? 'r' : 'l'),
          kind: 'gap',
          to: g.to,
          start,
          label: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 - 10, text: 'no link' },
        })
      }
    }
    setArrows(out)
  }, [scene, screens, selection, showAll, journey, tick])

  // Step badges: a screen can appear more than once in a journey.
  const badges = new Map<string, number[]>()
  journey?.steps.forEach((id, i) => badges.set(id, [...(badges.get(id) ?? []), i + 1]))
  const order = { link: 0, selected: 1, gap: 2, journey: 3 }
  const nameOf = (id: string) => screens.find((s) => s.id === id)?.name ?? id

  return (
    <svg ref={ref} className="flows-layer" aria-hidden>
      <defs>
        {(['link', 'selected', 'journey', 'gap'] as const).map((k) => (
          <marker key={k} id={`flow-head-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className={`flow-head flow-${k}`} />
          </marker>
        ))}
      </defs>
      {[...arrows]
        .sort((a, b) => order[a.kind] - order[b.kind])
        .map((a) => {
          const follow = onFollow && (a.kind === 'journey' || a.kind === 'gap')
          return (
          <g key={a.key} className={`flow flow-${a.kind} ${follow ? 'is-followable' : ''}`}>
            <path className="flow-line" d={a.d} markerEnd={`url(#flow-head-${a.kind})`} />
            {a.kind !== 'gap' && <circle cx={a.start.x} cy={a.start.y} r={4} />}
            {a.label && (
              <text x={a.label.x} y={a.label.y} textAnchor="middle">
                {a.label.text}
              </text>
            )}
            {follow && (
              // Wide invisible line on top of the arrow: the target for the pointer.
              <path
                className="flow-hit"
                d={a.d}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  onFollow(a.to)
                }}
              >
                <title>{`Go to “${nameOf(a.to)}”`}</title>
              </path>
            )}
          </g>
          )
        })}
      {journey &&
        screens
          .filter((s) => badges.has(s.id))
          .map((s) => (
            <g key={`badge/${s.id}`} className="flow-badge" transform={`translate(${s.x - 14}, ${s.y - 14})`}>
              <rect x={0} y={0} rx={14} height={28} width={Math.max(28, 12 + badges.get(s.id)!.join(' · ').length * 8)} />
              <text x={Math.max(28, 12 + badges.get(s.id)!.join(' · ').length * 8) / 2} y={19} textAnchor="middle">
                {badges.get(s.id)!.join(' · ')}
              </text>
            </g>
          ))}
    </svg>
  )
}
