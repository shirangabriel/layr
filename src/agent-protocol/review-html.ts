/**
 * Static review export: one self-contained HTML file that works like the Layr canvas (or a Figma
 * view link). Screens sit on a pannable, zoomable canvas in the designer's arrangement; tap actions
 * are hotspots that glide the camera to the screen they lead to, so the viewer always sees where
 * they are going. A minimap and a "3 / 21" indicator show where they are. Print → Save as PDF still
 * gives one screen per page.
 *
 * Controls: drag or scroll to pan; pinch or ⌘/Ctrl + scroll to zoom at the pointer; + / − / 0 (100%)
 * / 1 (fit all) / 2 (fit the current screen), ← → for the previous / next screen.
 */

export interface ReviewHotspot {
  x: number
  y: number
  w: number
  h: number
  to?: string
  back?: boolean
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
  const screens = placed
    .map((s, i) => {
      const spots = s.hotspots
        .map((h) => {
          const style = `left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px`
          if (h.back) return `<a class="hot" style="${style}" href="#" data-back title="Back"></a>`
          if (h.to && ids.has(h.to)) {
            const target = opts.screens.find((x) => x.id === h.to)!
            return `<a class="hot" style="${style}" href="#${anchor(h.to)}" data-to="${anchor(h.to)}" title="Go to ${esc(target.name)}"></a>`
          }
          return `<span class="hot is-missing" style="${style}" title="Goes to ${esc(h.to ?? '?')}, which isn't in this export"></span>`
        })
        .join('')
      return `<section class="screen" id="${anchor(s.id)}" data-name="${esc(s.name)}" data-n="${i + 1}" data-x="${s.lx}" data-y="${s.ly}" data-w="${s.width}" data-h="${s.height}" style="left:${s.lx}px;top:${s.ly}px;width:${s.width}px;--sw:${s.width}">
  <header class="label"><span class="n">${i + 1}</span> ${esc(s.name)}</header>
  <div class="frame" style="width:${s.width}px;height:${s.height}px">
    <img src="${s.png}" width="${s.width}" height="${s.height}" alt="${esc(s.name)}" draggable="false">${spots}
  </div>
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
  @media (prefers-reduced-motion: reduce) { .frame, .hot, .help { transition: none; } }
  @media print {
    @page { margin: 12mm; }
    html, body { height: auto; overflow: visible; display: block; background: #fff; }
    .top { position: static; background: none; border: none; }
    .tools, .mini, .help { display: none; }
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
  </div>
  <div class="mini" id="mini" aria-hidden="true"><div class="mini-inner" id="mini-inner"></div></div>
  <div class="help" id="help">Drag or scroll to move · pinch or ⌘ scroll to zoom · tap a button on a screen to follow the flow</div>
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
  }))
  const byId = new Map(screens.map((s) => [s.id, s]))
  const LABEL = 30
  const bounds = {
    x0: Math.min(...screens.map((s) => s.x)), y0: Math.min(...screens.map((s) => s.y)) - LABEL,
    x1: Math.max(...screens.map((s) => s.x + s.w)), y1: Math.max(...screens.map((s) => s.y + s.h)),
  }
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
    if (dragged || e.target.closest('.mini')) return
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
  })
  document.getElementById('hot').addEventListener('change', (e) => vp.classList.toggle('show-hot', e.target.checked))

  // ---- Minimap -------------------------------------------------------------------------------
  const mini = document.getElementById('mini')
  const inner = document.getElementById('mini-inner')
  const bw = bounds.x1 - bounds.x0, bh = bounds.y1 - bounds.y0
  const ms = Math.min(180 / bw, 130 / bh)
  inner.style.width = bw * ms + 'px'
  inner.style.height = bh * ms + 'px'
  miniRects = screens.map((s) => {
    const r = document.createElement('i')
    r.style.cssText = 'left:' + (s.x - bounds.x0) * ms + 'px;top:' + (s.y - bounds.y0) * ms + 'px;width:' + Math.max(2, s.w * ms) + 'px;height:' + Math.max(2, s.h * ms) + 'px'
    inner.appendChild(r)
    return r
  })
  const box = document.createElement('b')
  inner.appendChild(box)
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
