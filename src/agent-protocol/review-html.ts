/**
 * Static review export: one self-contained HTML file that works like the Layr canvas (or a Figma
 * view link). Screens sit on a pannable, zoomable canvas in the designer's arrangement; tap actions
 * are hotspots that glide the camera to the screen they lead to, so the viewer always sees where
 * they are going. A minimap and a "3 / 21" indicator show where they are. Print → Save as PDF still
 * gives one screen per page.
 *
 * Controls: drag or scroll to pan; pinch or ⌘/Ctrl + scroll to zoom at the pointer; + / − / 0 (100%)
 * / 1 (fit all) / 2 (fit the current screen), ← → for the previous / next screen. Flow (F) is the
 * canvas's flow view: screens move into the order a user goes through them, joined screen to screen
 * by right-angled arrows; back links and long jumps are chips under each screen.
 *
 * Play (P) opens the prototype on its own, one screen at a time at phone size, and tap actions
 * play their native transitions (src/motion) for iOS, Android or the web: the viewer's phone, else
 * the screen's device, switchable in the player.
 */
import { CARD_GAP, planTransition, type TransitionPlan } from '../motion/transitions.js'
import { STATUS_BAR_HEIGHT } from '../scene/types.js'
import { MOTION_PLATFORMS, TRANSITIONS, type MotionPlatform } from '../motion/types.js'
import { FLOW_ENTRY_Y, FLOW_LANE, FLOW_MAX_SPAN, flowLayout, type FlowLayout } from '../scene/flow-layout.js'
import type { ScreenExtent } from '../scene/layout.js'
import { laneOrder, rounded, type Pt, type Run } from '../scene/flow-route.js'
import type { Journey, MobileScreen } from '../scene/types.js'

export interface ReviewHotspot {
  x: number
  y: number
  w: number
  h: number
  to?: string
  back?: boolean
  /** The navigate's transition intent, when the action names one. */
  transition?: string
}

export interface ReviewScreen {
  id: string
  name: string
  /** CSS px (the image is `scale` times larger). */
  width: number
  height: number
  /** `data:image/png;base64,…` */
  png: string
  hotspots: ReviewHotspot[]
  /** Motion platform of the screen's device (Play mode). */
  motion?: MotionPlatform
  /** Height of the device frame (the image may be full length, taller). */
  viewHeight?: number
  /** Status bar height drawn at the top of the image (an iOS card starts below it). */
  statusBar?: number
  /** An open sheet or dialog: navigating here opens it (Play mode). */
  modal?: 'sheet' | 'dialog'
}

/** Every platform's transitions, baked into the page for Play mode. */
function bakedPlans(safeTop: number) {
  const plans: Record<string, Record<string, TransitionPlan>> = {}
  for (const p of MOTION_PLATFORMS) {
    plans[p] = {}
    for (const t of TRANSITIONS) plans[p]![t] = planTransition(p, t, { safeTop })
    plans[p]!.reduced = planTransition(p, 'push', { reducedMotion: true })
  }
  return plans
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const GAP_X = 64
const GAP_Y = 136

type Placed = ReviewScreen & { lx: number; ly: number }

/**
 * Rows as on the designer's canvas: screens whose top edges are close form a row, left to right.
 * Spacing is re-done with real heights (full-length screens are taller than their canvas slot).
 * Without positions: one row (a journey, in step order) or a roughly square grid.
 */
function layout(screens: ReviewScreen[], positions?: Record<string, { x: number; y: number }>, flow?: boolean): Placed[] {
  let rows: ReviewScreen[][]
  const pos = (s: ReviewScreen) => positions?.[s.id]
  if (!flow && screens.every((s) => pos(s))) {
    const sorted = [...screens].sort((a, b) => pos(a)!.y - pos(b)!.y || pos(a)!.x - pos(b)!.x)
    rows = []
    for (const s of sorted) {
      const row = rows[rows.length - 1]
      if (row && pos(s)!.y - pos(row[0]!)!.y < Math.min(...row.map((r) => r.height)) / 2) row.push(s)
      else rows.push([s])
    }
    for (const row of rows) row.sort((a, b) => pos(a)!.x - pos(b)!.x)
  } else if (flow) {
    rows = [screens]
  } else {
    const per = Math.max(1, Math.ceil(Math.sqrt(screens.length * 1.6)))
    rows = []
    for (let i = 0; i < screens.length; i += per) rows.push(screens.slice(i, i + per))
  }
  const out: Placed[] = []
  let y = 0
  for (const row of rows) {
    let x = 0
    for (const s of row) {
      out.push({ ...s, lx: x, ly: y })
      x += s.width + GAP_X
    }
    y += Math.max(...row.map((s) => s.height)) + GAP_Y
  }
  return out
}

/** Flow view: room kept above each screen for its name, and the smallest zoom jump chips shrink at. */
const LABEL_ROOM = 90
const JUMP_MIN_Z = 0.6

interface FlowView {
  /** Where each screen goes in the flow view. */
  at: Map<string, { x: number; y: number }>
  /** Arrows, one per pair of screens, as SVG. */
  svg: string
  /** Back links and long jumps of each screen: chips under it, not lines. */
  jumps: Map<string, { to: string; back: boolean }[]>
}

/**
 * The flow view, as the canvas's (⇧F): screens laid out left to right in the order a user moves
 * through them (flowLayout), one right-angled arrow per pair of screens from edge to edge, routed
 * through lanes in the column gaps; arrows into one screen merge. Back links and links that skip
 * far ahead (tab bars, "Home") would cross the whole flow, so they're chips under the screen.
 */
function flowView(placed: Placed[], journey: boolean): FlowView | null {
  const ids = new Set(placed.map((s) => s.id))
  const targets = new Map<string, string[]>()
  for (const s of placed) {
    const t = [...new Set(s.hotspots.filter((h) => !h.back && h.to && h.to !== s.id && ids.has(h.to)).map((h) => h.to!))]
    if (t.length) targets.set(s.id, t)
  }
  if (!targets.size) return null
  // flowLayout reads screens as the canvas has them: size, saved position, and navigate actions.
  const pseudo = placed.map((s) => ({
    id: s.id,
    name: s.name,
    width: s.width,
    height: s.height,
    x: s.lx,
    y: s.ly,
    pageId: 'p',
    nodes: Object.fromEntries((targets.get(s.id) ?? []).map((to, i) => [`n${i}`, { id: `n${i}`, action: { type: 'navigate', to } }])),
  })) as unknown as MobileScreen[]
  const journeys = journey ? [{ id: 'j', name: 'j', steps: placed.map((s) => s.id) }] : []
  const nameOf = new Map(placed.map((s) => [s.id, s.name]))
  const isJump = (f: FlowLayout, from: string, to: string) => {
    const a = f.column.get(from)
    const b = f.column.get(to)
    return a !== undefined && b !== undefined && (b <= a || b - a > FLOW_MAX_SPAN)
  }
  /**
   * Room each screen needs as drawn on the share page: its name label above (it keeps its size
   * on screen, so it takes more of the board when zoomed out) and its jump chips below. The
   * layout sees screens that tall, so lines and neighbours stay clear of both.
   */
  const chipRoom = (f: FlowLayout | null, s: Placed) => {
    if (!f) return 0
    const texts = (targets.get(s.id) ?? []).filter((to) => isJump(f, s.id, to)).map((to) => nameOf.get(to)!)
    if (!texts.length) return 0
    let rows = 1
    let x = 0
    for (const t of texts) {
      const w = Math.min(s.width, (t.length * 7 + 30) / JUMP_MIN_Z)
      if (x && x + w > s.width) { rows++; x = 0 }
      x += w + 6 / JUMP_MIN_Z
    }
    return (12 + rows * 30) / JUMP_MIN_Z
  }
  const run = (prev: FlowLayout | null) => {
    const room = new Map(placed.map((s) => [s.id, LABEL_ROOM + chipRoom(prev, s)]))
    return flowLayout(pseudo, {
      originX: 0,
      originY: 0,
      journeys: journeys as Journey[],
      extentOf: (m) => ({ width: m.width, height: m.height + room.get(m.id)! }) as ScreenExtent,
    })
  }
  // Which links are jumps depends on the columns, so lay out once, then again with chip room.
  const flow = run(run(null))
  // The screen itself sits below its label room.
  const box = new Map(placed.map((s) => {
    const b = flow.boxes.get(s.id)
    return [s.id, b && { x: b.x, y: b.y + LABEL_ROOM, w: s.width, h: s.height }]
  }))

  interface Draft { from: string; to: string; ys: number[]; gaps: number[]; groups: string[]; exit: Pt; end: Pt }
  const drafts: Draft[] = []
  const runs = new Map<number, Run[]>()
  const jumps = new Map<string, { to: string; back: boolean }[]>()
  for (const s of placed) {
    const S = box.get(s.id)
    const a = flow.column.get(s.id)
    if (!S || a === undefined) continue
    const forward: { to: string; T: { x: number; y: number; w: number; h: number } }[] = []
    for (const to of targets.get(s.id) ?? []) {
      const b = flow.column.get(to)
      const T = box.get(to)
      if (b === undefined || !T) continue
      if (isJump(flow, s.id, to)) jumps.set(s.id, [...(jumps.get(s.id) ?? []), { to, back: b <= a }])
      else forward.push({ to, T })
    }
    // Arrows leave the right edge one under another, in the order of where they're going.
    forward.sort((p, q) => p.T.y - q.T.y)
    forward.forEach(({ to, T }, i) => {
      const b = flow.column.get(to)!
      const y0 = S.y + Math.min(FLOW_ENTRY_Y + i * 22, S.h - 16)
      const ys = [y0, ...(flow.waypoints.get(`${s.id}>${to}`) ?? []), T.y + FLOW_ENTRY_Y]
      const gaps: number[] = []
      for (let l = a; l < b; l++) gaps.push(l)
      if (ys.length !== gaps.length + 1) return
      const groups = gaps.map((_, k) => (k === gaps.length - 1 ? `in:${to}` : `${s.id}>${to}`))
      drafts.push({ from: s.id, to, ys, gaps, groups, exit: { x: S.x + S.w, y: y0 }, end: { x: T.x, y: T.y + FLOW_ENTRY_Y } })
      gaps.forEach((g, k) => runs.set(g, [...(runs.get(g) ?? []), { gap: g, y1: ys[k]!, y2: ys[k + 1]!, dir: 1, group: groups[k]! }]))
    })
  }
  // A lane per group in each gap, ordered for the fewest crossings, centred in the gap.
  const laneX = new Map<string, number>()
  for (const [g, rs] of runs) {
    const order = laneOrder(rs)
    const left = flow.columns[g]!.x + flow.columns[g]!.w
    const right = flow.columns[g + 1]!.x
    const step = Math.min(FLOW_LANE * 1.4, (right - left - 48) / Math.max(1, order.length - 1))
    const x0 = (left + right) / 2 - (step * (order.length - 1)) / 2
    order.forEach((group, i) => laneX.set(`${g}|${group}`, x0 + i * step))
  }
  const anchor = (id: string) => `screen-${encodeURIComponent(id)}`
  const name = new Map(placed.map((s) => [s.id, s.name]))
  const svg = drafts
    .map(({ from, to, ys, gaps, groups, exit, end }) => {
      const pts: Pt[] = [exit]
      gaps.forEach((g, i) => {
        const x = laneX.get(`${g}|${groups[i]}`)!
        pts.push({ x, y: ys[i]! }, { x, y: ys[i + 1]! })
      })
      pts.push(end)
      const d = rounded(pts.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })), 12)
      return `<g class="arrow" data-from="${anchor(from)}" data-to="${anchor(to)}"><path class="line" d="${d}" marker-end="url(#flow-head)"/><path class="hit" d="${d}"><title>${esc(name.get(from)!)} → ${esc(name.get(to)!)}</title></path></g>`
    })
    .join('')
  const at = new Map([...box].filter(([, b]) => b).map(([id, b]) => [id, { x: b!.x, y: b!.y }]))
  return { at, svg, jumps }
}

export function buildReviewHtml(opts: {
  project: string
  title: string
  description?: string
  screens: ReviewScreen[]
  positions?: Record<string, { x: number; y: number }>
  flow?: boolean
  exportedAt?: Date
}): string {
  const ids = new Set(opts.screens.map((s) => s.id))
  const when = (opts.exportedAt ?? new Date()).toISOString().slice(0, 16).replace('T', ' ')
  const anchor = (id: string) => `screen-${encodeURIComponent(id)}`
  const placed = layout(opts.screens, opts.positions, opts.flow)
  const flow = flowView(placed, !!opts.flow)
  const screens = placed
    .map((s, i) => {
      const spots = s.hotspots
        .map((h) => {
          const style = `left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px`
          if (h.back) return `<a class="hot" style="${style}" href="#" data-back title="Back"></a>`
          if (h.to && ids.has(h.to)) {
            const target = opts.screens.find((x) => x.id === h.to)!
            const tr = h.transition && (TRANSITIONS as readonly string[]).includes(h.transition) ? ` data-transition="${h.transition}"` : ''
            return `<a class="hot" style="${style}" href="#${anchor(h.to)}" data-to="${anchor(h.to)}"${tr} title="Go to ${esc(target.name)}"></a>`
          }
          return `<span class="hot is-missing" style="${style}" title="Goes to ${esc(h.to ?? '?')}, which isn't in this export"></span>`
        })
        .join('')
      const play = ` data-motion="${s.motion ?? 'web'}" data-vh="${s.viewHeight ?? s.height}" data-sb="${s.statusBar ?? 0}"${s.modal ? ` data-modal="${s.modal}"` : ''}`
      const fa = flow?.at.get(s.id)
      const fl = fa ? ` data-fx="${fa.x}" data-fy="${fa.y}"` : ''
      const jumps = (flow?.jumps.get(s.id) ?? [])
        .map((j) => {
          const t = opts.screens.find((x) => x.id === j.to)!
          return `<a class="jump" href="#${anchor(j.to)}" data-to="${anchor(j.to)}" title="Go to ${esc(t.name)}">${j.back ? '↩' : '→'} ${esc(t.name)}</a>`
        })
        .join('')
      return `<section class="screen" id="${anchor(s.id)}" data-name="${esc(s.name)}" data-n="${i + 1}" data-x="${s.lx}" data-y="${s.ly}"${fl} data-w="${s.width}" data-h="${s.height}"${play} style="left:${s.lx}px;top:${s.ly}px;width:${s.width}px;--sw:${s.width}">
  <header class="label"><span class="n">${i + 1}</span> ${esc(s.name)}</header>
  <div class="frame" style="width:${s.width}px;height:${s.height}px">
    <img src="${s.png}" width="${s.width}" height="${s.height}" alt="${esc(s.name)}" draggable="false">${spots}
  </div>${jumps ? `\n  <nav class="jumps" aria-label="Also goes to">${jumps}</nav>` : ''}
</section>`
    })
    .join('\n')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>${esc(opts.title)} · ${esc(opts.project)}</title>
<style>
  :root { color-scheme: light; --bg: #E8E8EB; --ink: #1A1A1C; --muted: #6B6B70; --accent: #2F6FED; --card: #fff; }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body { margin: 0; display: flex; flex-direction: column; overflow: hidden; background: var(--bg); color: var(--ink); font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
  .top { flex: none; z-index: 5; display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; padding: 10px 16px 10px 24px; background: rgba(248,248,250,.94); backdrop-filter: blur(8px); border-bottom: 1px solid rgba(0,0,0,.08); }
  .top h1 { margin: 0; font-size: 15px; }
  .top p { margin: 0; color: var(--muted); font-size: 13px; }
  .tools { margin-left: auto; display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
  .tools label { color: var(--muted); display: flex; gap: 6px; align-items: center; cursor: pointer; font-size: 13px; }
  .group { display: flex; align-items: center; gap: 2px; padding: 2px; border-radius: 10px; background: var(--card); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
  .group button { min-width: 32px; height: 32px; padding: 0 8px; border: 0; border-radius: 8px; background: none; color: var(--ink); font: inherit; font-size: 13px; font-variant-numeric: tabular-nums; cursor: pointer; white-space: nowrap; }
  .group button:hover { background: rgba(0,0,0,.06); }
  .group button:disabled { opacity: .35; cursor: default; background: none; }
  .group button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .group .pct { min-width: 56px; }
  .group .where { max-width: 240px; overflow: hidden; text-overflow: ellipsis; }

  .viewport { position: relative; flex: 1; overflow: hidden; touch-action: none; cursor: grab; outline: none; user-select: none; -webkit-user-select: none; }
  .viewport.panning { cursor: grabbing; }
  .viewport.panning .hot { pointer-events: none; }
  .world { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
  .world.moving { will-change: transform; }
  .screen { position: absolute; }
  .label { position: absolute; left: 0; bottom: 100%; padding-bottom: 8px; white-space: nowrap; font-size: 13px; font-weight: 600; color: var(--muted); transform-origin: 0 100%; transform: scale(calc(1 / var(--z, 1))); pointer-events: none;
    /* Names stay readable at any zoom but never run past their screen, as in Figma. */
    max-width: calc(var(--sw) * var(--z, 1) * 1px); overflow: hidden; text-overflow: ellipsis; }
  .world.tiny .label { visibility: hidden; }
  .label .n { display: inline-block; min-width: 20px; padding: 0 6px; border-radius: 10px; background: var(--card); color: var(--ink); text-align: center; margin-right: 4px; }
  .frame { position: relative; border-radius: 28px; overflow: hidden; box-shadow: 0 18px 50px rgba(0,0,0,.16); background: #fff; transition: box-shadow .3s; }
  .frame img { display: block; width: 100%; height: 100%; user-select: none; -webkit-user-drag: none; }
  .screen.is-here .label { color: var(--ink); }
  .screen.flash .frame { box-shadow: 0 0 0 calc(4px / var(--z, 1)) var(--accent), 0 18px 50px rgba(0,0,0,.16); }
  .hot { position: absolute; border-radius: 8px; outline: calc(2px / var(--z, 1)) solid transparent; transition: outline-color .15s, background .15s; cursor: pointer; }
  .show-hot .hot, .hint-hot .hot, .hot:hover { outline-color: rgba(47,111,237,.85); background: rgba(47,111,237,.12); }
  .hot.is-missing { cursor: not-allowed; }
  .show-hot .hot.is-missing, .hint-hot .hot.is-missing { outline-style: dashed; outline-color: rgba(240,68,56,.8); background: rgba(240,68,56,.08); }

  /* Flow view (as the canvas's ⇧F): screens in flow order, joined edge to edge by right-angled arrows. */
  .flows { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; display: none; --k: calc(1 / clamp(.12, var(--z, 1), 2)); }
  .show-flow .flows { display: block; animation: flow-in .3s .4s both; }
  @keyframes flow-in { from { opacity: 0; } }
  .flows .line { fill: none; stroke: #8A8FA0; stroke-width: calc(1.75px * var(--k)); stroke-linejoin: round; transition: opacity .15s, stroke .15s; }
  .flows #flow-head path { fill: #8A8FA0; }
  .flows #flow-head-on path { fill: var(--accent); }
  .flows .hit { fill: none; stroke: transparent; stroke-width: calc(14px * var(--k)); pointer-events: stroke; cursor: pointer; }
  .flows .arrow:hover .line, .flows .arrow.is-related .line { stroke: var(--accent); stroke-width: calc(2.5px * var(--k)); marker-end: url(#flow-head-on); }
  .flows.has-focus .arrow:not(.is-related) { opacity: .2; }
  .viewport.panning .flows .hit, .viewport.panning .jump { pointer-events: none; }
  .world.relayout .screen { transition: left .5s cubic-bezier(.2, .8, .2, 1), top .5s cubic-bezier(.2, .8, .2, 1); }
  /* Back links and long jumps: chips under the screen, not lines across the flow. */
  .jumps { position: absolute; left: 0; top: 100%; display: none; flex-wrap: wrap; gap: 6px; padding-top: 12px; --jz: clamp(${JUMP_MIN_Z}, var(--z, 1), 1.5);
    width: calc(var(--sw) * var(--jz) * 1px); transform-origin: 0 0; transform: scale(calc(1 / var(--jz))); }
  .show-flow .jumps { display: flex; animation: flow-in .3s .4s both; }
  .world.tiny .jumps { visibility: hidden; }
  .jump { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 3px 10px; border-radius: 12px; background: var(--card); color: var(--muted); font-size: 12px; text-decoration: none; box-shadow: 0 1px 2px rgba(0,0,0,.08); }
  .jump:hover { color: var(--accent); }
  .group button.is-on { background: var(--accent); color: #fff; }
  .group button.is-on:hover { background: var(--accent); }

  .mini { position: absolute; right: 16px; bottom: 16px; z-index: 4; padding: 8px; border-radius: 12px; background: rgba(255,255,255,.92); box-shadow: 0 4px 20px rgba(0,0,0,.14); cursor: pointer; touch-action: none; }
  .mini-inner { position: relative; }
  .mini i { position: absolute; display: block; border-radius: 2px; background: #C9C9D0; }
  .mini i.is-here { background: var(--accent); opacity: .55; }
  .mini b { position: absolute; display: block; border: 1.5px solid var(--accent); border-radius: 3px; background: rgba(47,111,237,.08); pointer-events: none; }
  .help { position: absolute; left: 16px; bottom: 16px; z-index: 4; max-width: calc(100% - 260px); padding: 8px 12px; border-radius: 10px; background: rgba(26,26,28,.86); color: #fff; font-size: 12.5px; transition: opacity .4s; pointer-events: none; }
  .help.gone { opacity: 0; }
  @media (max-width: 640px) {
    .top { padding: 8px 12px; }
    .top p, .tools label, .group .where { display: none; }
    .mini { display: none; }
    .help { max-width: calc(100% - 32px); }
  }
  @media (prefers-reduced-motion: reduce) { .frame, .hot, .help { transition: none; } .show-flow .flows, .show-flow .jumps { animation: none; } .flows .line, .world.relayout .screen { transition: none; } }
  /* Play: the prototype at phone size, with native transitions (src/motion). */
  .player { position: fixed; inset: 0; z-index: 20; display: flex; flex-direction: column; background: #141416; color: #fff; }
  .player[hidden] { display: none; }
  .pl-bar { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 10px 16px; }
  .pl-bar .group { background: rgba(255,255,255,.1); box-shadow: none; }
  .pl-bar .group button { color: #fff; }
  .pl-bar .group button:hover { background: rgba(255,255,255,.12); }
  .pl-bar .group button.is-on { background: #fff; color: #141416; }
  .pl-where { font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pl-bar .spacer { flex: 1; }
  .pl-wrap { position: relative; flex: 1; overflow: hidden; }
  .pl-stage { position: absolute; left: 50%; top: 50%; overflow: hidden; border-radius: 28px; background: #000; box-shadow: 0 20px 60px rgba(0,0,0,.5); }
  .pl-layer { position: absolute; inset: 0; overflow-x: hidden; overflow-y: auto; background: #fff; backface-visibility: hidden; scrollbar-width: none; }
  .pl-layer::-webkit-scrollbar { display: none; }
  .pl-layer.is-card { border-radius: 10px 10px 0 0; }
  .pl-inner { position: relative; }
  .pl-inner img { display: block; width: 100%; height: 100%; user-select: none; -webkit-user-drag: none; }
  .pl-inner .hot { --z: 1; }
  .player.show-hot .hot { outline-color: rgba(47,111,237,.85); background: rgba(47,111,237,.12); }
  @media print {
    .player { display: none !important; }
    @page { margin: 12mm; }
    html, body { height: auto; overflow: visible; display: block; background: #fff; }
    .top { position: static; background: none; border: none; }
    .tools, .mini, .help, .flows, .jumps { display: none !important; }
    .viewport { overflow: visible; }
    .world { position: static; transform: none !important; --z: 1 !important; }
    .screen { position: static; break-inside: avoid; page-break-after: always; display: flex; flex-direction: column; align-items: center; width: auto !important; }
    .screen:last-child { page-break-after: auto; }
    .label { position: static; transform: none; }
    .frame { box-shadow: none; border: 1px solid #ddd; }
    .hot { display: none; }
  }
</style>
</head>
<body>
<div class="top">
  <h1>${esc(opts.title)}</h1>
  <p>${esc(opts.project)}${opts.description ? ` · ${esc(opts.description)}` : ''} · ${opts.screens.length} screen${opts.screens.length === 1 ? '' : 's'} · exported ${esc(when)} UTC</p>
  <div class="tools">
    <label><input type="checkbox" id="hot"> Show tap targets</label>
    <div class="group" role="group" aria-label="Screens">
      <button type="button" data-go="prev" title="Previous screen (←)" aria-label="Previous screen">‹</button>
      <button type="button" class="where" data-go="here" title="Zoom to this screen (2)"></button>
      <button type="button" data-go="next" title="Next screen (→)" aria-label="Next screen">›</button>
    </div>
    <div class="group" role="group" aria-label="View">
      ${flow ? `<button type="button" data-go="flow" aria-pressed="false" title="Flow view: screens in the order a user moves through them, with arrows (F)">↝ Flow</button>` : ''}
      <button type="button" data-go="play" title="Play the prototype with native transitions (P)">▶ Play</button>
    </div>
    <div class="group" role="group" aria-label="Zoom">
      <button type="button" data-zoom="out" title="Zoom out (−)" aria-label="Zoom out">−</button>
      <button type="button" class="pct" data-zoom="reset" title="Zoom to 100% (0)" aria-label="Zoom to 100%">100%</button>
      <button type="button" data-zoom="in" title="Zoom in (+)" aria-label="Zoom in">+</button>
      <button type="button" data-zoom="fit" title="Fit all screens (1)">Fit</button>
    </div>
  </div>
</div>
<div class="viewport" id="vp" tabindex="0" aria-label="Screens canvas">
  <div class="world" id="world">
${screens}
    <svg class="flows" id="flows" aria-hidden="true"><defs><marker id="flow-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z"/></marker><marker id="flow-head-on" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z"/></marker></defs>${flow?.svg ?? ''}</svg>
  </div>
  <div class="mini" id="mini" aria-hidden="true"><div class="mini-inner" id="mini-inner"></div></div>
  <div class="help" id="help">Drag or scroll to move · pinch or ⌘ scroll to zoom · tap a button on a screen to follow the flow${flow ? ' · ↝ Flow lays the screens out as a flow' : ''} · ▶ Play for the prototype</div>
</div>
<div class="player" id="player" hidden role="dialog" aria-label="Prototype">
  <div class="pl-bar">
    <div class="group"><button type="button" data-pl="close" title="Back to all screens (Esc)">✕</button><button type="button" data-pl="back" title="Back (←)">‹ Back</button></div>
    <span class="pl-where" id="pl-where"></span>
    <span class="spacer"></span>
    <div class="group" role="group" aria-label="Motion" id="pl-motion"></div>
  </div>
  <div class="pl-wrap" id="pl-wrap"><div class="pl-stage" id="pl-stage"></div></div>
</div>
<script>
{
  const vp = document.getElementById('vp')
  const world = document.getElementById('world')
  const pct = document.querySelector('.pct')
  const where = document.querySelector('.where')
  const help = document.getElementById('help')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const screens = [...document.querySelectorAll('.screen')].map((el) => ({
    el, id: el.id, name: el.dataset.name, n: +el.dataset.n,
    x: +el.dataset.x, y: +el.dataset.y, w: +el.dataset.w, h: +el.dataset.h,
    // Saved arrangement, and the flow view's (when the screen has a place in it).
    home: { x: +el.dataset.x, y: +el.dataset.y },
    flow: el.dataset.fx ? { x: +el.dataset.fx, y: +el.dataset.fy } : null,
  }))
  const byId = new Map(screens.map((s) => [s.id, s]))
  const LABEL = 30
  let bounds
  function measure() {
    bounds = {
      x0: Math.min(...screens.map((s) => s.x)), y0: Math.min(...screens.map((s) => s.y)) - LABEL,
      x1: Math.max(...screens.map((s) => s.x + s.w)), y1: Math.max(...screens.map((s) => s.y + s.h)),
    }
  }
  measure()
  const MIN = 0.05, MAX = 4, PAD = 48
  const minW = Math.min(...screens.map((s) => s.w))
  // The camera: the world point at the centre of the viewport, and the zoom.
  let cam = { x: 0, y: 0, z: 1 }
  let anim = 0, here = null, moveTimer = 0, frame = 0
  let miniRects = []

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
  const view = () => { const r = vp.getBoundingClientRect(); return { w: r.width, h: r.height, l: r.left, t: r.top } }
  const toWorld = (cx, cy) => { const v = view(); return { x: cam.x + (cx - v.l - v.w / 2) / cam.z, y: cam.y + (cy - v.t - v.h / 2) / cam.z } }

  function render() {
    frame = 0
    const v = view()
    world.style.transform = 'translate(' + (v.w / 2 - cam.x * cam.z) + 'px,' + (v.h / 2 - cam.y * cam.z) + 'px) scale(' + cam.z + ')'
    world.style.setProperty('--z', String(cam.z))
    world.classList.toggle('tiny', cam.z * minW < 56)
    pct.textContent = Math.round(cam.z * 100) + '%'
    world.classList.add('moving')
    clearTimeout(moveTimer)
    // Once still, drop will-change so the browser redraws the screens sharp at this zoom.
    moveTimer = setTimeout(() => world.classList.remove('moving'), 160)
    updateHere()
    drawMini(v)
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(render) }
  const stop = () => { if (anim) cancelAnimationFrame(anim); anim = 0 }
  const hideHelp = () => help.classList.add('gone')

  // Which screen the viewer is on: the one nearest the centre of the view.
  function updateHere() {
    let best = null, bestD = Infinity
    for (const s of screens) {
      const dx = Math.max(s.x - cam.x, 0, cam.x - (s.x + s.w))
      const dy = Math.max(s.y - cam.y, 0, cam.y - (s.y + s.h))
      const d = Math.hypot(dx, dy)
      if (d < bestD) { bestD = d; best = s }
    }
    if (best === here) return
    if (here) here.el.classList.remove('is-here')
    here = best
    if (here) {
      here.el.classList.add('is-here')
      where.textContent = here.n + ' / ' + screens.length + ' · ' + here.name
    }
    document.querySelector('[data-go=prev]').disabled = !here || here.n === 1
    document.querySelector('[data-go=next]').disabled = !here || here.n === screens.length
    miniRects.forEach((r, i) => r.classList.toggle('is-here', screens[i] === here))
  }

  // ---- Cameras -------------------------------------------------------------------------------
  function fitAll() {
    const v = view()
    const z = clamp(Math.min((v.w - PAD * 2) / (bounds.x1 - bounds.x0), (v.h - PAD * 2) / (bounds.y1 - bounds.y0)), MIN, 1)
    return { x: (bounds.x0 + bounds.x1) / 2, y: (bounds.y0 + bounds.y1) / 2, z }
  }
  const fitZ = (s) => { const v = view(); return Math.min((v.w - PAD * 2) / s.w, (v.h - PAD * 2) / (s.h + LABEL), 2) }
  /** A camera on screen s. keep: stay at the current zoom when it shows the screen reasonably. */
  function camFor(s, keep) {
    const v = view()
    const fit = fitZ(s)
    let z = keep && cam.z >= fit * 0.55 && cam.z <= Math.max(fit, 1) * 2 ? cam.z : Math.min(fit, 1)
    z = clamp(z, MIN, MAX)
    const x = s.x + s.w / 2
    // A screen taller than the view: show its top, as a person would start reading.
    const y = (s.h + LABEL) * z > v.h - PAD * 2 ? s.y - LABEL - PAD / z + v.h / 2 / z : s.y + (s.h - LABEL) / 2
    return { x, y, z }
  }

  /** Glide like the canvas: ease the centre, ease the zoom in log space, and pull back mid-way when far. */
  function glide(to, done) {
    stop()
    const from = { x: cam.x, y: cam.y, z: cam.z }
    const v = view()
    const span = Math.hypot(to.x - from.x, to.y - from.y) * Math.min(from.z, to.z) / Math.max(v.w, v.h)
    if (reduced || span + Math.abs(Math.log(to.z / from.z)) < 0.002) { cam = to; schedule(); if (done) done(); return }
    const dip = span > 0.5 ? Math.min(0.55, 0.12 + (span - 0.5) * 0.18) : 0
    const ms = Math.min(1000, 360 + 240 * Math.sqrt(span))
    const t0 = performance.now()
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms)
      const e = ease(t)
      const z = Math.exp(Math.log(from.z) + (Math.log(to.z) - Math.log(from.z)) * e) * (1 - dip * Math.sin(Math.PI * t))
      cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z }
      render()
      if (t < 1) anim = requestAnimationFrame(step)
      else { anim = 0; if (done) done() }
    }
    anim = requestAnimationFrame(step)
  }

  function flash(s) {
    s.el.classList.add('flash')
    setTimeout(() => s.el.classList.remove('flash'), 1400)
  }

  // ---- Following the flow --------------------------------------------------------------------
  const trail = []
  /** from: the screen whose button was tapped (Back returns there), else the one in view. */
  function go(s, remember = true, from = here) {
    if (!s) return
    if (remember && from && from !== s) trail.push(from)
    hideHelp()
    glide(camFor(s, true), () => flash(s))
  }
  function back() { go(trail.pop(), false) }

  function zoomAt(z, cx, cy) {
    stop()
    const v = view()
    if (cx === undefined) { cx = v.l + v.w / 2; cy = v.t + v.h / 2 }
    const p = toWorld(cx, cy)
    const nz = clamp(z, MIN, MAX)
    cam = { x: p.x - (cx - v.l - v.w / 2) / nz, y: p.y - (cy - v.t - v.h / 2) / nz, z: nz }
    schedule()
  }
  /** Zoom steps of the buttons and keys glide around the centre, to stay smooth. */
  const zoomStep = (f) => glide({ x: cam.x, y: cam.y, z: clamp(cam.z * f, MIN, MAX) })
  function pan(dx, dy) { stop(); cam = { x: cam.x - dx / cam.z, y: cam.y - dy / cam.z, z: cam.z }; schedule() }

  // ---- Input: like the canvas / Figma --------------------------------------------------------
  vp.addEventListener('wheel', (e) => {
    e.preventDefault()
    hideHelp()
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view().h : 1
    if (e.ctrlKey || e.metaKey) {
      // Pinch on a trackpad sends small deltas; a mouse wheel notch ~100: cap it to ~1.3x a notch.
      const d = clamp(e.deltaY * unit, -30, 30)
      zoomAt(cam.z * Math.exp(-d * 0.009), e.clientX, e.clientY)
    } else {
      const sideways = e.shiftKey && !e.deltaX
      pan(-(sideways ? e.deltaY : e.deltaX) * unit, -(sideways ? 0 : e.deltaY) * unit)
    }
  }, { passive: false })

  // Safari's trackpad pinch.
  let gz = 1
  vp.addEventListener('gesturestart', (e) => { e.preventDefault(); gz = cam.z })
  vp.addEventListener('gesturechange', (e) => { e.preventDefault(); zoomAt(gz * e.scale, e.clientX, e.clientY) })
  vp.addEventListener('gestureend', (e) => e.preventDefault())

  // Drag to pan; two fingers pinch. A tap that didn't move still follows a link.
  const pts = new Map()
  let dragged = false, pinch = null
  vp.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.mini')) return
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pts.size === 1) dragged = false
    if (pts.size === 2) {
      const [a, b] = [...pts.values()]
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: cam.z }
    }
    stop()
  })
  addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId)
    if (!p) return
    if (pts.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y
      if (!dragged && Math.hypot(dx, dy) < 4) return
      if (!dragged) vp.setPointerCapture?.(e.pointerId)
      dragged = true
      vp.classList.add('panning')
      hideHelp()
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      pan(dx, dy)
    } else if (pts.size === 2 && pinch) {
      dragged = true
      const [a0, b0] = [...pts.values()]
      const mid0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const [a, b] = [...pts.values()]
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      pan(mid.x - mid0.x, mid.y - mid0.y)
      zoomAt(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d, mid.x, mid.y)
    }
  })
  const lift = (e) => {
    pts.delete(e.pointerId)
    if (pts.size < 2) pinch = null
    if (!pts.size) setTimeout(() => vp.classList.remove('panning'))
  }
  addEventListener('pointerup', lift)
  addEventListener('pointercancel', lift)

  vp.addEventListener('click', (e) => {
    const a = e.target.closest('a.hot')
    if (a) e.preventDefault()
    const jump = e.target.closest('a.jump')
    if (jump) e.preventDefault()
    if (dragged || e.target.closest('.mini')) return
    const arrow = e.target.closest('.flows .arrow')
    if (arrow) return go(byId.get(arrow.dataset.to), true, byId.get(arrow.dataset.from))
    if (jump) return go(byId.get(jump.dataset.to), true, byId.get(jump.closest('.screen').id))
    if (a && a.hasAttribute('data-back')) return back()
    if (a && a.dataset.to) return go(byId.get(a.dataset.to), true, byId.get(a.closest('.screen').id))
    // A tap on a screen outside its tap targets shows where they are, like a prototype.
    if (e.target.closest('.frame')) {
      vp.classList.add('hint-hot')
      setTimeout(() => vp.classList.remove('hint-hot'), 700)
    }
  })
  vp.addEventListener('dblclick', (e) => {
    const s = e.target.closest('.screen')
    if (s && !e.target.closest('a.hot')) go(byId.get(s.id))
  })

  addEventListener('keydown', (e) => {
    if (!player.hidden) return playerKey(e)
    if (e.target.closest && e.target.closest('input, select, textarea')) return
    const mod = e.metaKey || e.ctrlKey
    const k = e.key, c = e.code
    if (k === '+' || k === '=' || c === 'NumpadAdd') zoomStep(1.5)
    else if (k === '-' || k === '_' || c === 'NumpadSubtract') zoomStep(1 / 1.5)
    else if (c === 'Digit0' || c === 'Numpad0') glide({ x: cam.x, y: cam.y, z: 1 })
    else if (c === 'Digit1' && !mod) glide(fitAll())
    else if (c === 'Digit2' && !mod && here) glide(camFor(here, false))
    else if (k === 'ArrowRight' && !mod && here) go(screens[here.n] || null)
    else if (k === 'ArrowLeft' && !mod && here) go(screens[here.n - 2] || null)
    else if (k === 'Backspace' && trail.length) back()
    else if ((k === 'p' || k === 'P') && !mod) openPlayer(here || screens[0])
    else if ((k === 'f' || k === 'F') && !mod && flowBtn) toggleFlow()
    else return
    e.preventDefault()
  })

  document.querySelector('.tools').addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const z = b.dataset.zoom, g = b.dataset.go
    hideHelp()
    if (z === 'in') zoomStep(1.5)
    else if (z === 'out') zoomStep(1 / 1.5)
    else if (z === 'reset') glide({ x: cam.x, y: cam.y, z: 1 })
    else if (z === 'fit') glide(fitAll())
    else if (g === 'prev' && here) go(screens[here.n - 2] || null)
    else if (g === 'next' && here) go(screens[here.n] || null)
    else if (g === 'here' && here) glide(camFor(here, false))
    else if (g === 'play') openPlayer(here || screens[0])
    else if (g === 'flow') toggleFlow()
  })

  // ---- Flow view: arrows from tap targets to the screens they open ---------------------------
  const flows = document.getElementById('flows')
  const flowBtn = document.querySelector('[data-go=flow]')
  const arrowEls = [...flows.querySelectorAll('.arrow')]
  let relayoutTimer = 0
  /** Screens glide into the flow arrangement (or back to the saved one) and the camera fits it. */
  function toggleFlow(on = !vp.classList.contains('show-flow')) {
    vp.classList.toggle('show-flow', on)
    flowBtn.classList.toggle('is-on', on)
    flowBtn.setAttribute('aria-pressed', String(on))
    hideHelp()
    focusFlow(null)
    if (!reduced) {
      world.classList.add('relayout')
      clearTimeout(relayoutTimer)
      relayoutTimer = setTimeout(() => world.classList.remove('relayout'), 550)
    }
    for (const s of screens) {
      const p = (on && s.flow) || s.home
      s.x = p.x; s.y = p.y
      s.el.style.left = p.x + 'px'
      s.el.style.top = p.y + 'px'
    }
    measure()
    buildMini()
    here = null
    glide(fitAll())
  }
  // The screen under the pointer brings out its own arrows (in and out) and fades the rest.
  let focusId = null
  function focusFlow(id) {
    if (id === focusId) return
    focusId = id
    let any = false
    for (const el of arrowEls) {
      const rel = !!id && (el.dataset.from === id || el.dataset.to === id)
      el.classList.toggle('is-related', rel)
      any = any || rel
    }
    flows.classList.toggle('has-focus', any)
  }
  world.addEventListener('pointerover', (e) => {
    if (!vp.classList.contains('show-flow') || e.target.closest('.flows')) return
    const s = e.target.closest('.screen')
    focusFlow(s ? s.id : null)
  })
  world.addEventListener('pointerleave', () => focusFlow(null))
  document.getElementById('hot').addEventListener('change', (e) => vp.classList.toggle('show-hot', e.target.checked))

  // ---- Minimap -------------------------------------------------------------------------------
  const mini = document.getElementById('mini')
  const inner = document.getElementById('mini-inner')
  let bw, bh, ms
  const box = document.createElement('b')
  function buildMini() {
    bw = bounds.x1 - bounds.x0; bh = bounds.y1 - bounds.y0
    ms = Math.min(180 / bw, 130 / bh)
    inner.style.width = bw * ms + 'px'
    inner.style.height = bh * ms + 'px'
    inner.innerHTML = ''
    miniRects = screens.map((s) => {
      const r = document.createElement('i')
      r.style.cssText = 'left:' + (s.x - bounds.x0) * ms + 'px;top:' + (s.y - bounds.y0) * ms + 'px;width:' + Math.max(2, s.w * ms) + 'px;height:' + Math.max(2, s.h * ms) + 'px'
      r.classList.toggle('is-here', s === here)
      inner.appendChild(r)
      return r
    })
    inner.appendChild(box)
  }
  buildMini()
  function drawMini(v) {
    const x0 = cam.x - v.w / 2 / cam.z, y0 = cam.y - v.h / 2 / cam.z
    const l = clamp((x0 - bounds.x0) * ms, -4, bw * ms), t = clamp((y0 - bounds.y0) * ms, -4, bh * ms)
    const r = clamp((x0 + v.w / cam.z - bounds.x0) * ms, 0, bw * ms + 4), b = clamp((y0 + v.h / cam.z - bounds.y0) * ms, 0, bh * ms + 4)
    box.style.cssText = 'left:' + l + 'px;top:' + t + 'px;width:' + Math.max(4, r - l) + 'px;height:' + Math.max(4, b - t) + 'px'
  }
  let miniDrag = false
  const miniTo = (e, smooth) => {
    const r = inner.getBoundingClientRect()
    const to = { x: bounds.x0 + (e.clientX - r.left) / ms, y: bounds.y0 + (e.clientY - r.top) / ms, z: cam.z }
    hideHelp()
    if (smooth) glide(to)
    else { stop(); cam = to; schedule() }
  }
  mini.addEventListener('pointerdown', (e) => { miniDrag = true; mini.setPointerCapture(e.pointerId); miniTo(e, true) })
  mini.addEventListener('pointermove', (e) => { if (miniDrag && e.buttons) miniTo(e, false) })
  mini.addEventListener('pointerup', () => { miniDrag = false })


  // ---- Play: one screen at a time at phone size, tap actions with native transitions -------
  const PLANS = ${JSON.stringify(bakedPlans(STATUS_BAR_HEIGHT))}
  const CARD_TOP = ${STATUS_BAR_HEIGHT + CARD_GAP}
  const player = document.getElementById('player')
  const stage = document.getElementById('pl-stage')
  const wrap = document.getElementById('pl-wrap')
  const ua = navigator.userAgent
  const deviceOS = /android/i.test(ua) ? 'android' : /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1) ? 'ios' : null
  const LABEL_OS = { ios: 'iOS', android: 'Android', web: 'Web' }
  const linearOk = !!(window.CSS && CSS.supports && CSS.supports('transition-timing-function', 'linear(0, 1)'))
  const easeOf = (t) => (t.easing.startsWith('linear(') && !linearOk ? 'cubic-bezier(0.25, 0.9, 0.3, 1)' : t.easing)
  let motionChoice = 'auto', pstack = [], busy = false
  const autoMotion = () => deviceOS || (pstack[0] ? pstack[0].s.el.dataset.motion : 'web') || 'web'
  const motion = () => (motionChoice === 'auto' ? autoMotion() : motionChoice)
  // An image can't move its sheet or dialog apart from the screen behind it, so those fade in.
  const flat = (intent) => (intent === 'sheet' || intent === 'dialog' ? 'fade' : intent)
  const planFor = (intent) => (reduced && intent !== 'none' ? PLANS[motion()].reduced : PLANS[motion()][intent] || PLANS[motion()].push)
  const REST = ['transform', 'filter', 'borderRadius', 'opacity', 'boxShadow', 'transformOrigin']

  function makeLayer(s, card) {
    const d = document.createElement('div')
    d.className = 'pl-layer' + (card ? ' is-card' : '')
    const inner = document.createElement('div')
    inner.className = 'pl-inner'
    inner.style.width = s.w + 'px'
    inner.style.height = s.h + 'px'
    inner.appendChild(s.el.querySelector('.frame > img').cloneNode())
    for (const a of s.el.querySelectorAll('.frame > .hot')) inner.appendChild(a.cloneNode())
    // A card starts below the status bar, so its own status bar isn't drawn in it.
    if (card) { d.style.top = CARD_TOP + 'px'; inner.style.marginTop = -(+s.el.dataset.sb || 0) + 'px' }
    d.appendChild(inner)
    return d
  }
  function rest(entry, behind) {
    for (const k of REST) entry.el.style[k] = ''
    if (behind) { Object.assign(entry.el.style, behind); entry.el.style.transformOrigin = 'center top' }
  }
  /** Lay out the layers a stack needs at rest: the top, and the screen behind it if it's a card. */
  function settle() {
    const top = pstack[pstack.length - 1]
    const keep = new Set([top])
    if (top.card && pstack.length > 1) keep.add(pstack[pstack.length - 2])
    for (const e of pstack) if (!keep.has(e) && e.el.isConnected) e.el.remove()
    if (top.card && pstack.length > 1) {
      const below = pstack[pstack.length - 2]
      if (!below.el.isConnected) stage.insertBefore(below.el, top.el)
      rest(below, top.behind)
    }
    rest(top, null)
    fit(top.s)
    document.getElementById('pl-where').textContent = top.s.n + ' / ' + screens.length + ' · ' + top.s.name
  }
  function fit(s) {
    const r = wrap.getBoundingClientRect()
    const vh = +s.el.dataset.vh || s.h
    const k = Math.min(1, (r.width - 32) / s.w, (r.height - 32) / vh)
    stage.style.width = s.w + 'px'
    stage.style.height = vh + 'px'
    stage.style.transform = 'translate(-50%, -50%) scale(' + k + ')'
  }
  function animate(parts, timing, done) {
    if (!timing.duration) { done(); return }
    busy = true
    const anims = parts.filter((p) => p.el && p.frames.length).map((p) => p.el.animate(p.frames, { duration: timing.duration, easing: easeOf(timing), fill: 'both' }))
    Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => {
      done()
      anims.forEach((a) => a.cancel())
      busy = false
    })
  }
  function playTo(s, intent) {
    if (busy || !s) return
    const top = pstack[pstack.length - 1]
    const it = flat(intent || s.el.dataset.modal || (motion() === 'web' ? 'fade' : 'push'))
    const plan = planFor(it)
    const entry = { s, intent: it, card: !!plan.card, behind: plan.card ? plan.exit[plan.exit.length - 1] : null, el: makeLayer(s, !!plan.card) }
    stage.appendChild(entry.el)
    pstack.push(entry)
    if (entry.card) top.el.style.transformOrigin = 'center top'
    animate([{ el: entry.el, frames: plan.enter }, { el: top.el, frames: plan.exit }], plan.timing, settle)
  }
  function playBack() {
    if (busy || pstack.length < 2) return
    const top = pstack[pstack.length - 1]
    const under = pstack[pstack.length - 2]
    if (!under.el.isConnected) stage.insertBefore(under.el, top.el)
    if (under.card && pstack.length > 2) {
      const below = pstack[pstack.length - 3]
      if (!below.el.isConnected) stage.insertBefore(below.el, under.el)
      rest(below, under.behind)
    }
    const plan = planFor(top.intent)
    animate([{ el: top.el, frames: plan.back.leave }, { el: under.el, frames: plan.back.reveal }], plan.back.timing, () => {
      pstack.pop()
      top.el.remove()
      settle()
    })
  }
  function drawMotion() {
    const box = document.getElementById('pl-motion')
    box.innerHTML = ''
    for (const m of ['auto', 'ios', 'android', 'web']) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = m === 'auto' ? 'Auto (' + LABEL_OS[autoMotion()] + ')' : LABEL_OS[m]
      b.className = m === motionChoice ? 'is-on' : ''
      b.title = 'Play transitions as ' + (m === 'auto' ? 'this device, else the screen’s device' : LABEL_OS[m]) + ' does'
      b.onclick = () => { motionChoice = m; drawMotion() }
      box.appendChild(b)
    }
  }
  function openPlayer(s) {
    if (!s) return
    stage.innerHTML = ''
    pstack = [{ s, intent: 'none', card: false, behind: null, el: makeLayer(s, false) }]
    stage.appendChild(pstack[0].el)
    player.hidden = false
    player.classList.toggle('show-hot', document.getElementById('hot').checked)
    hideHelp()
    drawMotion()
    settle()
  }
  function closePlayer() {
    const top = pstack[pstack.length - 1]
    player.hidden = true
    stage.innerHTML = ''
    vp.focus({ preventScroll: true })
    if (top) { cam = camFor(top.s, false); render() }
  }
  function playerKey(e) {
    if (e.key === 'Escape') closePlayer()
    else if (e.key === 'ArrowLeft' || e.key === 'Backspace') playBack()
    else return
    e.preventDefault()
  }
  stage.addEventListener('click', (e) => {
    const a = e.target.closest('a.hot')
    if (!a) {
      if (e.target.closest('.pl-inner')) { player.classList.add('show-hot'); setTimeout(() => player.classList.toggle('show-hot', document.getElementById('hot').checked), 700) }
      return
    }
    e.preventDefault()
    if (a.hasAttribute('data-back')) playBack()
    else if (a.dataset.to) playTo(byId.get(a.dataset.to), a.dataset.transition)
  })
  player.querySelector('[data-pl=close]').onclick = closePlayer
  player.querySelector('[data-pl=back]').onclick = playBack
  addEventListener('resize', () => { if (!player.hidden && pstack.length) fit(pstack[pstack.length - 1].s) })
  // #play opens straight into the prototype (#play=<screen anchor> on a given screen).
  if (location.hash.startsWith('#play')) setTimeout(() => openPlayer(byId.get(decodeURIComponent(location.hash.slice(6))) || screens[0]))

  // ---- Start ---------------------------------------------------------------------------------
  addEventListener('resize', schedule)
  function start() {
    const target = byId.get(decodeURIComponent(location.hash.slice(1)))
    if (target) { cam = camFor(target, false); return }
    const all = fitAll()
    if (all.z >= 0.3) { cam = all; return }
    // Many screens: open on the first row at a readable size, like the start of a board.
    const v = view()
    const first = screens.filter((s) => s.y === screens[0].y)
    const rowH = Math.max(...first.map((s) => s.h)) + LABEL
    const z = clamp(Math.min((v.h - PAD * 2) / rowH, 1), 0.3, 1)
    const rowW = Math.max(...first.map((s) => s.x + s.w)) - bounds.x0
    const x = rowW * z <= v.w - PAD * 2 ? bounds.x0 + rowW / 2 : bounds.x0 - PAD / z + v.w / 2 / z
    cam = { x, y: screens[0].y - LABEL + rowH / 2, z }
  }
  start()
  render()
  setTimeout(hideHelp, 6000)
  vp.focus({ preventScroll: true })
}
</script>
</body>
</html>
`
}
