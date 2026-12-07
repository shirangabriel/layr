/**
 * Prototype flows on the canvas: an arrow from every node with a `navigate`
 * action to the screen it opens, and the active journey's path with numbered
 * steps. Drawn in world coordinates over the screens; measured from the DOM
 * so arrows start at the real button, wherever layout put it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FLOW_ENTRY_Y, FLOW_LANE, FLOW_MAX_SPAN, type FlowLayout } from '../scene/flow-layout'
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
  /** Screens the arrow joins. */
  from: string
  to: string
  start: { x: number; y: number }
  label?: { x: number; y: number; text: string }
  /** Flow view: the bit inside the source frame, drawn over the screens (the rest runs under them). */
  stub?: string
  /** Flow view, back link or long jump: no line, a chip beside the frame ("↩ Today", "→ Pause"). */
  chip?: { x: number; y: number; text: string; side: 'l' | 'r' }
}

type Pt = { x: number; y: number }

/** Right-angled polyline with rounded corners. */
function rounded(points: Pt[], r = 10): string {
  const pts = points.filter((p, i) => i === 0 || Math.abs(p.x - points[i - 1].x) > 0.5 || Math.abs(p.y - points[i - 1].y) > 0.5)
  // Drop points in the middle of a straight run.
  const clean = pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true
    const a = pts[i - 1]
    const b = pts[i + 1]
    return !((Math.abs(a.x - p.x) < 0.5 && Math.abs(p.x - b.x) < 0.5) || (Math.abs(a.y - p.y) < 0.5 && Math.abs(p.y - b.y) < 0.5))
  })
  let d = `M ${clean[0].x} ${clean[0].y}`
  for (let i = 1; i < clean.length; i++) {
    const p = clean[i]
    const next = clean[i + 1]
    if (!next) {
      d += ` L ${p.x} ${p.y}`
      break
    }
    const prev = clean[i - 1]
    const k = Math.min(r, Math.hypot(p.x - prev.x, p.y - prev.y) / 2, Math.hypot(next.x - p.x, next.y - p.y) / 2)
    const ux = Math.sign(p.x - prev.x)
    const uy = Math.sign(p.y - prev.y)
    const vx = Math.sign(next.x - p.x)
    const vy = Math.sign(next.y - p.y)
    d += ` L ${p.x - ux * k} ${p.y - uy * k} Q ${p.x} ${p.y} ${p.x + vx * k} ${p.y + vy * k}`
  }
  return d
}

/** A vertical run in a column gap: in at `y1` from one side, out at `y2` on the other. */
interface Run {
  gap: number
  y1: number
  y2: number
  /** +1: enters from the left; -1: from the right. */
  dir: 1 | -1
  /** Runs in a group share a lane (arrows into the same screen, or the same pair of screens). */
  group: string
}

/** Crossings between runs if each group's lane is at its index in `order`. */
function crossings(runs: Run[], order: string[]): number {
  const at = new Map(order.map((g, i) => [g, i]))
  let n = 0
  for (const p of runs) {
    for (const q of runs) {
      if (p === q || p.group === q.group) continue
      const xp = at.get(p.group)!
      const xq = at.get(q.group)!
      const lo = Math.min(q.y1, q.y2)
      const hi = Math.max(q.y1, q.y2)
      // p's horizontal in (from its side to its lane) and out (from its lane to the other side).
      const inSpan = p.dir === 1 ? xq < xp : xq > xp
      if (inSpan && p.y1 > lo && p.y1 < hi) n++
      const outSpan = p.dir === 1 ? xq > xp : xq < xp
      if (outSpan && p.y2 > lo && p.y2 < hi) n++
    }
  }
  return n
}

/** Lane order in one gap: the fewest crossings among a few natural orders. */
function laneOrder(runs: Run[]): string[] {
  const groups = [...new Set(runs.map((r) => r.group))]
  if (groups.length < 2) return groups
  const stat = (g: string, f: (r: Run) => number) => {
    const rs = runs.filter((r) => r.group === g)
    return rs.reduce((s, r) => s + f(r), 0) / rs.length
  }
  const keys: ((r: Run) => number)[] = [
    (r) => r.y1,
    (r) => -r.y1,
    (r) => r.y2,
    (r) => -r.y2,
    (r) => (r.y2 - r.y1) * r.dir,
    (r) => (r.y1 - r.y2) * r.dir,
  ]
  let best = groups
  let bestN = Infinity
  for (const f of keys) {
    const order = [...groups].sort((a, b) => stat(a, f) - stat(b, f))
    const n = crossings(runs, order)
    if (n < bestN) {
      bestN = n
      best = order
    }
  }
  return best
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

/**
 * Flow view: every arrow leaves its screen on the side facing the target, runs through a lane in
 * each column gap (along the waypoints the layout reserved between the screens of the columns it
 * crosses), and arrives at one point on the target. Arrows into the same screen share their last
 * lane, so they merge like a wireflow diagram.
 */
function routeFlow(
  flow: FlowLayout,
  scene: Scene,
  screens: MobileScreen[],
  journey: Journey | null,
  pairs: Set<string>,
  selScreen: string | undefined,
  selNode: string | null,
  nodeBox: (screenId: string, nodeId: string) => Box | null,
): Arrow[] {
  interface Draft {
    arrow: Omit<Arrow, 'd' | 'stub'>
    /** Start inside the source frame, and where it leaves the frame. */
    start: Pt
    exit: Pt
    ys: number[]
    gaps: number[]
    /** Lane group in each gap. */
    groups: string[]
    end: Pt
  }
  const drafts: Draft[] = []
  const chips: Arrow[] = []
  const runs = new Map<number, Run[]>()
  const plan = (key: string, from: string, to: string, start: Pt, kind: Arrow['kind'], label?: string) => {
    const a = flow.column.get(from)
    const b = flow.column.get(to)
    const S = flow.boxes.get(from)
    const T = flow.boxes.get(to)
    const sw = screens.find((s) => s.id === from)?.width
    if (a === undefined || b === undefined || a === b || !S || !T || !sw) return
    const dir: 1 | -1 = b > a ? 1 : -1
    if (dir === -1 || b - a > FLOW_MAX_SPAN) {
      // Back links and long jumps: a loop across the flow is hard to follow, so they're a chip
      // just outside the frame, on the side the button is nearest; click it to go there.
      const name = screens.find((s) => s.id === to)?.name ?? to
      const side = start.x - S.x < S.x + sw - start.x ? 'l' : 'r'
      const edge = side === 'l' ? S.x - 10 : S.x + sw + 10
      const prefix = kind === 'gap' ? 'No link → ' : dir === -1 ? '↩ ' : '→ '
      const short = name.length > 22 ? `${name.slice(0, 21).trimEnd()}…` : name
      chips.push({
        key,
        kind,
        from,
        to,
        start,
        d: '',
        stub: `M ${start.x} ${start.y} L ${edge} ${start.y}`,
        chip: { x: edge, y: start.y, text: `${prefix}${short}`, side },
      })
      return
    }
    const ys = [start.y, ...(flow.waypoints.get(`${from}>${to}`) ?? []), T.y + FLOW_ENTRY_Y]
    const gaps: number[] = []
    for (let l = a; l !== b; l += dir) gaps.push(dir === 1 ? l : l - 1)
    if (ys.length !== gaps.length + 1) return // layout out of date (a screen just appeared)
    const groups = gaps.map((_, i) => (i === gaps.length - 1 ? `in:${to}:${dir}` : `${from}>${to}`))
    const draft: Draft = {
      arrow: { key, kind, from, to, start, label: label ? { x: 0, y: 0, text: label } : undefined },
      start,
      exit: { x: dir === 1 ? S.x + sw : S.x, y: start.y },
      ys,
      gaps,
      groups,
      end: { x: dir === 1 ? T.x : T.x + T.w, y: T.y + FLOW_ENTRY_Y },
    }
    drafts.push(draft)
    gaps.forEach((g, i) => {
      runs.set(g, [...(runs.get(g) ?? []), { gap: g, y1: ys[i], y2: ys[i + 1], dir, group: groups[i] }])
    })
  }

  for (const s of screens) {
    const S = flow.boxes.get(s.id)
    if (!S) continue
    for (const n of Object.values(s.nodes ?? {})) {
      if (n.action?.type !== 'navigate' || n.action.to === s.id) continue
      const to = n.action.to
      const T = flow.boxes.get(to)
      if (!T) continue
      const nb = nodeBox(s.id, n.id)
      if (!nb) continue
      const right = (flow.column.get(to) ?? 0) > (flow.column.get(s.id) ?? 0)
      const frameH = S.h
      const start = {
        x: right ? Math.min(nb.x + nb.w, S.x + s.width) : Math.max(nb.x, S.x),
        y: Math.min(S.y + frameH - 8, Math.max(S.y + 8, nb.y + nb.h / 2)),
      }
      const inJourney = pairs.has(`${s.id}>${to}`)
      const selected = selNode ? selNode === n.id && selScreen === s.id : selScreen === s.id
      plan(`${s.id}/${n.id}`, s.id, to, start, inJourney ? 'journey' : selected ? 'selected' : 'link')
    }
  }
  if (journey) {
    for (const g of journeyGaps(scene, journey)) {
      const S = flow.boxes.get(g.from)
      const sw = screens.find((s) => s.id === g.from)?.width ?? 0
      if (!S) continue
      const right = (flow.column.get(g.to) ?? 0) > (flow.column.get(g.from) ?? 0)
      plan(`gap/${g.index}`, g.from, g.to, { x: right ? S.x + sw : S.x, y: S.y + FLOW_ENTRY_Y + 24 }, 'gap', 'no link')
    }
  }

  // A lane per group in each gap, ordered for the fewest crossings, centred in the gap.
  const laneX = new Map<string, number>()
  for (const [g, rs] of runs) {
    const order = laneOrder(rs)
    const left = flow.columns[g].x + flow.columns[g].w
    const right = flow.columns[g + 1].x
    const step = Math.min(FLOW_LANE, (right - left - 48) / Math.max(1, order.length - 1))
    const x0 = (left + right) / 2 - (step * (order.length - 1)) / 2
    order.forEach((group, i) => laneX.set(`${g}|${group}`, x0 + i * step))
  }

  const lines = drafts.map(({ arrow, start, exit, ys, gaps, groups, end }) => {
    const pts: Pt[] = [exit]
    const lanes = gaps.map((g, i) => laneX.get(`${g}|${groups[i]}`)!)
    lanes.forEach((x, i) => pts.push({ x, y: ys[i] }, { x, y: ys[i + 1] }))
    pts.push(end)
    return {
      ...arrow,
      label: arrow.label && { ...arrow.label, x: lanes[0], y: (ys[0] + ys[1]) / 2 },
      d: rounded(pts),
      stub: Math.abs(exit.x - start.x) > 1 ? `M ${start.x} ${start.y} L ${exit.x} ${exit.y}` : undefined,
    }
  })
  return [...lines, ...chips]
}

export function FlowsLayer({
  scene,
  screens,
  selection,
  showAll,
  journey,
  scale,
  flow,
  onFollow,
}: {
  scene: Scene
  /** Screens on the canvas, with their canvas positions. */
  screens: MobileScreen[]
  selection: Selection
  showAll: boolean
  journey: Journey | null
  scale: number
  /** Flow view: screens are laid out as a wireflow and every arrow is routed in right-angled lanes. */
  flow?: FlowLayout | null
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

  // Flow view: the screen under the pointer (or the selected one) brings out its own arrows and
  // fades the rest, so one path can be followed through a busy flow.
  const [hovered, setHovered] = useState<string | null>(null)
  useEffect(() => {
    const world = ref.current?.parentElement
    if (!world || !flow) return
    const over = (e: Event) => {
      const el = (e.target as Element).closest?.<HTMLElement>('.mobile-screen')
      if (el || !(e.target as Element).closest?.('.flows-layer')) setHovered(el?.dataset.screenId ?? null)
    }
    const leave = () => setHovered(null)
    world.addEventListener('pointerover', over)
    world.addEventListener('pointerleave', leave)
    return () => {
      world.removeEventListener('pointerover', over)
      world.removeEventListener('pointerleave', leave)
      setHovered(null)
    }
  }, [flow])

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
    if (flow) {
      setArrows(routeFlow(flow, scene, screens, journey, pairs, selScreen, selNode, nodeBox))
      return
    }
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
          from: s.id,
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
          from: g.from,
          to: g.to,
          start,
          label: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 - 10, text: 'no link' },
        })
      }
    }
    setArrows(out)
  }, [scene, screens, selection, showAll, journey, tick, flow])

  // Step badges: a screen can appear more than once in a journey.
  const badges = new Map<string, number[]>()
  journey?.steps.forEach((id, i) => badges.set(id, [...(badges.get(id) ?? []), i + 1]))
  const order = { link: 0, selected: 1, gap: 2, journey: 3 }
  const nameOf = (id: string) => screens.find((s) => s.id === id)?.name ?? id

  const sorted = [...arrows].sort((a, b) => order[a.kind] - order[b.kind])
  const focus = flow ? (hovered ?? selection?.screenId ?? null) : null
  const related = (a: Arrow) => !!focus && (a.from === focus || a.to === focus)
  const focused = !!focus && arrows.some(related)
  const cls = (a: Arrow, extra = '') => `flow flow-${a.kind} ${related(a) ? 'is-related' : ''} ${extra}`
  const follow = (e: { stopPropagation: () => void }, to: string) => {
    e.stopPropagation()
    onFollow?.(to)
  }
  const line = (a: Arrow) => {
    // Journey arrows are clickable (glide to the next step); in the flow view every arrow is.
    const followable = onFollow && (flow || a.kind === 'journey' || a.kind === 'gap')
    return (
      <g key={a.key} className={cls(a, followable ? 'is-followable' : '')}>
        <path className="flow-line" d={a.d} markerEnd={`url(#flow-head-${a.kind})`} />
        {!flow && a.kind !== 'gap' && <circle cx={a.start.x} cy={a.start.y} r={4} />}
        {a.label && (
          <text x={a.label.x} y={a.label.y} textAnchor="middle">
            {a.label.text}
          </text>
        )}
        {followable && (
          // Wide invisible line on top of the arrow: the target for the pointer.
          <path className="flow-hit" d={a.d} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => follow(e, a.to)}>
            <title>{`Go to “${nameOf(a.to)}”`}</title>
          </path>
        )}
      </g>
    )
  }
  // Chips keep a readable size when zoomed out (up to a point, so they don't swamp the screens).
  const chipScale = 1 / Math.max(scale, 0.75)
  // Chips on the same side of a screen stack downwards instead of overlapping.
  const chipY = new Map<string, number>()
  {
    const placed = new Map<string, number[]>()
    for (const a of [...arrows].filter((x) => x.chip).sort((p, q) => p.chip!.y - q.chip!.y)) {
      const lane = `${a.from}|${a.chip!.side}`
      const ys = placed.get(lane) ?? []
      let y = a.chip!.y
      const step = 28 * chipScale
      if (ys.some((o) => Math.abs(o - y) < step - 0.5)) y = Math.max(...ys) + step
      ys.push(y)
      placed.set(lane, ys)
      chipY.set(a.key, y)
    }
  }
  const chipStub = (a: Arrow) => {
    const c = a.chip!
    const y = chipY.get(a.key) ?? c.y
    if (Math.abs(y - a.start.y) < 1) return `M ${a.start.x} ${a.start.y} L ${c.x} ${y}`
    const bend = c.x + (c.side === 'l' ? 4 : -4)
    return `M ${a.start.x} ${a.start.y} L ${bend} ${a.start.y} L ${bend} ${y} L ${c.x} ${y}`
  }
  const chip = (a: Arrow) => {
    const c = a.chip!
    const w = Math.round(c.text.length * 7.4 + 18)
    const x0 = c.side === 'l' ? -w : 0
    return (
      <g
        key={`${a.key}/chip`}
        className={cls(a, 'flow-chip')}
        transform={`translate(${c.x} ${chipY.get(a.key) ?? c.y}) scale(${chipScale})`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => follow(e, a.to)}
      >
        <title>{`Go to “${nameOf(a.to)}”`}</title>
        <rect x={x0} y={-12} width={w} height={24} rx={12} />
        <text x={x0 + w / 2} y={4.5} textAnchor="middle">
          {c.text}
        </text>
      </g>
    )
  }

  return (
    <>
      {flow && (
        // Flow view: the lanes run under the screens; stubs, dots and back-link chips stay on top.
        <svg className={`flows-layer is-under ${focused ? 'has-focus' : ''}`} aria-hidden>
          {sorted.filter((a) => !a.chip).map(line)}
        </svg>
      )}
      <svg ref={ref} className={`flows-layer ${flow ? 'is-flow' : ''} ${focused ? 'has-focus' : ''}`} aria-hidden>
        <defs>
          {(['link', 'selected', 'journey', 'gap'] as const).map((k) => (
            <marker key={k} id={`flow-head-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" className={`flow-head flow-${k}`} />
            </marker>
          ))}
        </defs>
        {flow
          ? sorted.map((a) => (
              <g key={a.key} className={cls(a)}>
                {a.chip ? (
                  // To the chip, bending down if it was stacked under another one.
                  <path className="flow-line" d={chipStub(a)} />
                ) : (
                  a.stub && <path className="flow-line" d={a.stub} />
                )}
                {a.kind !== 'gap' && <circle cx={a.start.x} cy={a.start.y} r={4} />}
              </g>
            ))
          : sorted.map(line)}
        {flow && sorted.filter((a) => a.chip).map(chip)}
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
    </>
  )
}
