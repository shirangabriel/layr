/**
 * "Flow" canvas view (arrows on): screens laid out as a wireflow, left to right in the order a
 * user moves through them, so the arrows run in tidy right-angled lanes instead of across the
 * canvas. Display-only, like "Arrange by journey": stored coordinates are untouched, and turning
 * the view off puts every screen back where it was saved.
 *
 * A small layered-graph layout (Sugiyama style):
 *  1. Edges are the navigate actions between shown screens, plus consecutive journey steps.
 *  2. Each connected group is laid out on its own and the groups are stacked top to bottom;
 *     screens with no links at all form a last row.
 *  3. Cycles are broken by adding journey steps first, then the other links in saved reading
 *     order; a link that would close a loop is a back link and is laid out reversed.
 *  4. Columns come from the longest path; an edge spanning several columns gets a waypoint in each
 *     column it crosses, so it has a lane of its own between the screens there.
 *  5. Order within a column: a few barycenter sweeps; then heights: each item is pulled towards
 *     the items it connects to, without overlapping.
 *
 * The arrows themselves are routed by FlowsLayer from what this returns (it knows where each
 * button is): out of the screen, along the waypoints, and through a lane in each column gap.
 * Back links and long jumps get no line: FlowsLayer draws a chip at the button ("↩ Today").
 */
import type { ScreenExtent } from './layout.ts'
import type { Journey, MobileScreen, ScenePage } from './types.ts'

/** Room in a column gap per lane, and the smallest gap. */
export const FLOW_LANE = 14
const MIN_GAP_X = 180
/** Vertical room between screens stacked in a column (name label above, state chips below). */
const GAP_Y = 150
/** Between a screen and a waypoint, and between two waypoints. */
const GAP_WAYPOINT = 64
const GAP_WAYPOINTS = 22
/** Between connected groups, and before the row of unlinked screens. */
const GAP_GROUP = 220
/** Links that skip more columns than this are drawn as a jump chip, not a line. */
export const FLOW_MAX_SPAN = 2
/** Where arrows meet a screen: this far below its top. */
export const FLOW_ENTRY_Y = 56

export interface FlowBox {
  x: number
  y: number
  w: number
  h: number
}

export interface FlowLayout {
  /** Where each screen is drawn. */
  positions: Map<string, { x: number; y: number }>
  /** The room each screen takes as drawn (inline states, full length), at its flow position. */
  boxes: Map<string, FlowBox>
  /** Column of each linked screen. */
  column: Map<string, number>
  /** Left edge and width of every column. */
  columns: { x: number; w: number }[]
  /**
   * Waypoint heights of each forward edge `from>to`: one per column strictly between the two
   * screens' columns.
   */
  waypoints: Map<string, number[]>
}

export interface FlowOptions {
  originX?: number
  originY?: number
  extentOf?: (s: MobileScreen) => ScreenExtent | undefined
  journeys?: Journey[]
  pages?: ScenePage[]
}

/** Navigate targets of a screen's nodes, in tree order (duplicates and self-links dropped). */
export function navigateTargets(s: MobileScreen): string[] {
  const out: string[] = []
  for (const n of Object.values(s.nodes ?? {})) {
    if (n.action?.type === 'navigate' && n.action.to !== s.id && !out.includes(n.action.to)) out.push(n.action.to)
  }
  return out
}

interface Item {
  /** Screen id, or `null` for a waypoint. */
  id: string | null
  /** Edge a waypoint belongs to (`from>to` in travel order) and its index along it. */
  edge?: string
  hop?: number
  layer: number
  h: number
  y: number
  /** Order within the layer. */
  pos: number
  up: Item[]
  down: Item[]
}

export function flowLayout(
  screens: MobileScreen[],
  { originX = 80, originY = 80, extentOf, journeys = [], pages = [] }: FlowOptions = {},
): FlowLayout {
  const byId = new Map(screens.map((s) => [s.id, s]))
  const w = (s: MobileScreen) => extentOf?.(s)?.width ?? s.width
  const h = (s: MobileScreen) => extentOf?.(s)?.height ?? s.height

  // —— 1. Edges (unique, between shown screens) ——
  const out = new Map<string, string[]>()
  const edgeKeys = new Set<string>()
  const addEdge = (a: string, b: string) => {
    if (a === b || !byId.has(a) || !byId.has(b) || edgeKeys.has(`${a}>${b}`)) return
    edgeKeys.add(`${a}>${b}`)
    out.set(a, [...(out.get(a) ?? []), b])
  }
  for (const s of screens) for (const to of navigateTargets(s)) addEdge(s.id, to)
  for (const j of journeys) j.steps.forEach((id, i) => j.steps[i + 1] && addEdge(id, j.steps[i + 1]))

  // Seed order: journey starts, then screens nothing leads to, then saved position.
  const pageIndex = new Map(pages.map((p, i) => [p.id, i]))
  const indeg = new Map<string, number>()
  for (const [, tos] of out) for (const t of tos) indeg.set(t, (indeg.get(t) ?? 0) + 1)
  const journeyStart = new Map<string, number>()
  journeys.forEach((j, i) => j.steps[0] && !journeyStart.has(j.steps[0]) && journeyStart.set(j.steps[0], i))
  const rank = (s: MobileScreen) => [
    journeyStart.get(s.id) ?? Infinity,
    indeg.get(s.id) ? 1 : 0,
    pageIndex.get(s.pageId) ?? 0,
    s.y,
    s.x,
  ]
  const seeds = [...screens].sort((a, b) => {
    const ra = rank(a)
    const rb = rank(b)
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i]
    return 0
  })

  // —— 2. Connected groups ——
  const neighbours = new Map<string, Set<string>>()
  for (const k of edgeKeys) {
    const [a, b] = k.split('>')
    if (!neighbours.has(a)) neighbours.set(a, new Set())
    if (!neighbours.has(b)) neighbours.set(b, new Set())
    neighbours.get(a)!.add(b)
    neighbours.get(b)!.add(a)
  }
  const groupOf = new Map<string, number>()
  const groups: string[][] = []
  for (const s of seeds) {
    if (!neighbours.has(s.id) || groupOf.has(s.id)) continue
    const g: string[] = []
    const stack = [s.id]
    groupOf.set(s.id, groups.length)
    while (stack.length) {
      const id = stack.pop()!
      g.push(id)
      for (const n of neighbours.get(id)!) {
        if (!groupOf.has(n)) {
          groupOf.set(n, groups.length)
          stack.push(n)
        }
      }
    }
    groups.push(g)
  }

  const column = new Map<string, number>()
  const waypoints = new Map<string, number[]>()
  /** Items of every group, by layer, for the shared column widths. */
  const groupLayers: Item[][][] = []
  const screenItem = new Map<string, Item>()

  for (const g of groups) {
    const inGroup = new Set(g)
    const order = seeds.filter((s) => inGroup.has(s.id)).map((s) => s.id)

    // —— 3. Break cycles. Journey steps go first (they say which way the flow runs), then every
    // other link in saved reading order; a link that would close a loop is a "back" link and is
    // laid out reversed. ——
    const seedRank = new Map(order.map((id, i) => [id, i]))
    const succ = new Map<string, Set<string>>()
    const reaches = (from: string, to: string) => {
      const seen = new Set([from])
      const stack = [from]
      while (stack.length) {
        const id = stack.pop()!
        if (id === to) return true
        for (const n of succ.get(id) ?? []) {
          if (seen.has(n)) continue
          seen.add(n)
          stack.push(n)
        }
      }
      return false
    }
    const dag: [string, string][] = []
    const accept = (a: string, b: string) => {
      if (a === b || !inGroup.has(a) || !inGroup.has(b)) return
      const [x, y] = reaches(b, a) ? [b, a] : [a, b]
      if (!succ.has(x)) succ.set(x, new Set())
      succ.get(x)!.add(y)
      dag.push([x, y])
    }
    for (const j of journeys) j.steps.forEach((id, i) => j.steps[i + 1] && accept(id, j.steps[i + 1]))
    for (const id of order) for (const t of out.get(id) ?? []) accept(id, t)
    // Topological order, ties by reading order: the initial order within each column.
    const indegree = new Map(order.map((id) => [id, 0]))
    for (const [, tos] of succ) for (const t of tos) indegree.set(t, indegree.get(t)! + 1)
    const ready = order.filter((id) => indegree.get(id) === 0)
    const discovered: string[] = []
    while (ready.length) {
      ready.sort((a, b) => seedRank.get(a)! - seedRank.get(b)!)
      const id = ready.shift()!
      discovered.push(id)
      for (const t of succ.get(id) ?? []) {
        indegree.set(t, indegree.get(t)! - 1)
        if (indegree.get(t) === 0) ready.push(t)
      }
    }

    // —— 4. Layers: longest path over the DAG ——
    const preds = new Map<string, string[]>()
    const succs = new Map<string, string[]>()
    for (const [a, b] of dag) {
      if (a === b) continue
      if ((succs.get(a) ?? []).includes(b)) continue
      succs.set(a, [...(succs.get(a) ?? []), b])
      preds.set(b, [...(preds.get(b) ?? []), a])
    }
    const layer = new Map<string, number>()
    const remaining = new Map(discovered.map((id) => [id, (preds.get(id) ?? []).length]))
    const queue = discovered.filter((id) => remaining.get(id) === 0)
    for (const id of queue) layer.set(id, 0)
    while (queue.length) {
      const id = queue.shift()!
      for (const t of succs.get(id) ?? []) {
        layer.set(t, Math.max(layer.get(t) ?? 0, layer.get(id)! + 1))
        remaining.set(t, remaining.get(t)! - 1)
        if (remaining.get(t) === 0) queue.push(t)
      }
    }

    const layers: Item[][] = []
    const put = (it: Item) => {
      while (layers.length <= it.layer) layers.push([])
      it.pos = layers[it.layer].length
      layers[it.layer].push(it)
    }
    for (const id of discovered) {
      const s = byId.get(id)!
      const it: Item = { id, layer: layer.get(id) ?? 0, h: h(s), y: 0, pos: 0, up: [], down: [] }
      screenItem.set(id, it)
      column.set(id, it.layer)
      put(it)
    }
    // Waypoints for every forward edge that spans more than one column. Back links (to an
    // earlier column) and long jumps are drawn as a chip at the button, so they need no lane.
    const chains = new Map<string, Item[]>()
    for (const k of edgeKeys) {
      const [a, b] = k.split('>')
      if (!inGroup.has(a)) continue
      const la = layer.get(a)!
      const lb = layer.get(b)!
      if (la > lb || lb - la > FLOW_MAX_SPAN) continue
      const lo = Math.min(la, lb)
      const hi = Math.max(la, lb)
      const pairKey = la <= lb ? `${a}>${b}` : `${b}>${a}`
      if (chains.has(pairKey)) continue
      let prev = screenItem.get(la <= lb ? a : b)!
      const chain: Item[] = []
      for (let l = lo + 1; l < hi; l++) {
        const it: Item = { id: null, edge: pairKey, hop: l - lo - 1, layer: l, h: 0, y: 0, pos: 0, up: [prev], down: [] }
        prev.down.push(it)
        put(it)
        chain.push(it)
        prev = it
      }
      const last = screenItem.get(la <= lb ? b : a)!
      prev.down.push(last)
      last.up.push(prev)
      chains.set(pairKey, chain)
    }

    // —— 5a. Order within layers: barycenter sweeps ——
    const bary = (it: Item, side: 'up' | 'down') => {
      const ns = it[side]
      return ns.length ? ns.reduce((sum, n) => sum + n.pos, 0) / ns.length : it.pos
    }
    for (let sweep = 0; sweep < 8; sweep++) {
      const downward = sweep % 2 === 0
      const range = downward ? layers.map((_, i) => i).slice(1) : layers.map((_, i) => i).slice(0, -1).reverse()
      for (const l of range) {
        const side = downward ? 'up' : 'down'
        const keyed = layers[l].map((it) => ({ it, k: bary(it, side) }))
        keyed.sort((a, b) => a.k - b.k || a.it.pos - b.it.pos)
        layers[l] = keyed.map((x) => x.it)
        layers[l].forEach((it, i) => (it.pos = i))
      }
    }

    // —— 5b. Heights: stack, then pull each item towards its neighbours ——
    const anchor = (it: Item) => it.y + (it.id ? Math.min(FLOW_ENTRY_Y + 40, it.h / 2) : 0)
    const gapBetween = (a: Item, b: Item) => (a.id && b.id ? GAP_Y : !a.id && !b.id ? GAP_WAYPOINTS : GAP_WAYPOINT)
    // Place a column's items as close to where they want to be as they can go without
    // overlapping: items that collide merge into a block centred on their wishes (so repeated
    // passes balance out instead of drifting down).
    const pack = (items: Item[], want: (it: Item) => number) => {
      type Block = { items: Item[]; offs: number[]; top: number; h: number }
      const wish = new Map(items.map((it) => [it, want(it)]))
      const blocks: Block[] = []
      for (const it of items) {
        let b: Block = { items: [it], offs: [0], top: wish.get(it)!, h: it.h }
        while (blocks.length) {
          const prev = blocks[blocks.length - 1]
          const gap = gapBetween(prev.items[prev.items.length - 1], b.items[0])
          if (prev.top + prev.h + gap <= b.top) break
          blocks.pop()
          const shift = prev.h + gap
          const merged: Block = {
            items: [...prev.items, ...b.items],
            offs: [...prev.offs, ...b.offs.map((o) => o + shift)],
            top: 0,
            h: shift + b.h,
          }
          merged.top = merged.items.reduce((sum, x, i) => sum + wish.get(x)! - merged.offs[i], 0) / merged.items.length
          b = merged
        }
        blocks.push(b)
      }
      for (const b of blocks) b.items.forEach((x, i) => (x.y = b.top + b.offs[i]))
    }
    for (const items of layers) pack(items, () => 0)
    for (let pass = 0; pass < 6; pass++) {
      const downward = pass % 2 === 0
      const range = downward ? layers.map((_, i) => i).slice(1) : layers.map((_, i) => i).slice(0, -1).reverse()
      for (const l of range) {
        pack(layers[l], (it) => {
          const ns = downward ? it.up : it.down
          if (!ns.length) return it.y
          const target = ns.reduce((sum, n) => sum + anchor(n), 0) / ns.length
          return target - (anchor(it) - it.y)
        })
      }
    }
    groupLayers.push(layers)
    for (const [key, chain] of chains) {
      waypoints.set(key, chain.map((it) => it.y))
    }
  }

  // —— Columns, shared by every group ——
  const columnCount = Math.max(0, ...groupLayers.map((ls) => ls.length))
  const colW = Array.from({ length: columnCount }, (_, l) =>
    Math.max(0, ...groupLayers.flatMap((ls) => (ls[l] ?? []).filter((it) => it.id).map((it) => w(byId.get(it.id!)!)))),
  )
  // Lanes needed in each gap: one per edge crossing it (a generous upper bound).
  const crossing = Array.from({ length: columnCount }, () => 0)
  for (const k of edgeKeys) {
    const [a, b] = k.split('>')
    const la = column.get(a)
    const lb = column.get(b)
    if (la === undefined || lb === undefined || la > lb || lb - la > FLOW_MAX_SPAN) continue
    for (let l = la; l < lb; l++) crossing[l]++
  }
  const columns: { x: number; w: number }[] = []
  let x = originX
  for (let l = 0; l < columnCount; l++) {
    columns.push({ x, w: colW[l] })
    x += colW[l] + Math.max(MIN_GAP_X, 72 + crossing[l] * FLOW_LANE)
  }

  // —— Stack the groups ——
  const positions = new Map<string, { x: number; y: number }>()
  const boxes = new Map<string, FlowBox>()
  let top = originY
  groupLayers.forEach((layers) => {
    const items = layers.flat()
    const minY = Math.min(...items.map((it) => it.y))
    const dy = top - minY
    let bottom = top
    for (const it of items) {
      it.y += dy
      bottom = Math.max(bottom, it.y + it.h)
      if (!it.id) continue
      const s = byId.get(it.id)!
      const at = { x: columns[it.layer].x, y: it.y }
      positions.set(it.id, at)
      boxes.set(it.id, { ...at, w: w(s), h: it.h })
    }
    for (const it of items) {
      if (it.id || !it.edge) continue
      const ys = waypoints.get(it.edge)
      if (ys) ys[it.hop!] = it.y
    }
    top = bottom + GAP_GROUP
  })

  // —— Screens with no links: one more row, wrapping at the flow's width ——
  const loose = seeds.filter((s) => !column.has(s.id))
  if (loose.length) {
    const right = Math.max(x, originX + 4 * (loose[0].width + MIN_GAP_X))
    let lx = originX
    let rowH = 0
    for (const s of loose) {
      if (lx > originX && lx + w(s) > right) {
        lx = originX
        top += rowH + GAP_Y
        rowH = 0
      }
      positions.set(s.id, { x: lx, y: top })
      boxes.set(s.id, { x: lx, y: top, w: w(s), h: h(s) })
      lx += w(s) + 96
      rowH = Math.max(rowH, h(s))
    }
  }

  return { positions, boxes, column, columns, waypoints }
}
