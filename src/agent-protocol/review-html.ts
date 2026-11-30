/**
 * Static review export: one self-contained HTML file with every screen of a page or journey
 * as an image, tap actions as clickable hotspots (navigate jumps to that screen, back goes back),
 * and a print stylesheet (Print → Save as PDF gives one screen per page).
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

export function buildReviewHtml(opts: {
  project: string
  title: string
  description?: string
  screens: ReviewScreen[]
  exportedAt?: Date
}): string {
  const ids = new Set(opts.screens.map((s) => s.id))
  const when = (opts.exportedAt ?? new Date()).toISOString().slice(0, 16).replace('T', ' ')
  const anchor = (id: string) => `screen-${encodeURIComponent(id)}`
  const screens = opts.screens
    .map((s, i) => {
      const spots = s.hotspots
        .map((h) => {
          const style = `left:${h.x}px;top:${h.y}px;width:${h.w}px;height:${h.h}px`
          if (h.back) return `<a class="hot" style="${style}" href="#" data-back title="Back"></a>`
          if (h.to && ids.has(h.to)) {
            const target = opts.screens.find((x) => x.id === h.to)!
            return `<a class="hot" style="${style}" href="#${anchor(h.to)}" title="Go to ${esc(target.name)}"></a>`
          }
          return `<span class="hot is-missing" style="${style}" title="Goes to ${esc(h.to ?? '?')}, which isn't in this export"></span>`
        })
        .join('')
      return `<section class="screen" id="${anchor(s.id)}">
  <header><span class="n">${i + 1}</span> ${esc(s.name)}</header>
  <div class="frame" style="width:${s.width}px;height:${s.height}px">
    <img src="${s.png}" width="${s.width}" height="${s.height}" alt="${esc(s.name)}">${spots}
  </div>
</section>`
    })
    .join('\n')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(opts.title)} · ${esc(opts.project)}</title>
<style>
  :root { color-scheme: light; --bg: #ECECEF; --ink: #1A1A1C; --muted: #6B6B70; --accent: #2F6FED; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
  .top { position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; gap: 4px 16px; align-items: baseline; padding: 14px 24px; background: rgba(236,236,239,.92); backdrop-filter: blur(8px); border-bottom: 1px solid rgba(0,0,0,.08); }
  .top h1 { margin: 0; font-size: 16px; }
  .top p { margin: 0; color: var(--muted); }
  .top label { margin-left: auto; color: var(--muted); display: flex; gap: 6px; align-items: center; cursor: pointer; }
  main { display: flex; flex-wrap: wrap; gap: 56px 48px; padding: 32px 24px 64px; align-items: flex-start; }
  .screen header { margin: 0 0 10px; font-weight: 600; color: var(--muted); }
  .screen header .n { display: inline-block; min-width: 20px; padding: 0 6px; border-radius: 10px; background: #fff; color: var(--ink); text-align: center; margin-right: 4px; }
  .frame { position: relative; border-radius: 28px; overflow: hidden; box-shadow: 0 18px 50px rgba(0,0,0,.16); background: #fff; }
  .frame img { display: block; width: 100%; height: 100%; }
  .hot { position: absolute; border-radius: 8px; outline: 2px solid transparent; transition: outline-color .15s, background .15s; }
  .show-hot .hot, .hot:hover { outline-color: rgba(47,111,237,.85); background: rgba(47,111,237,.12); }
  .hot.is-missing { cursor: not-allowed; }
  .show-hot .hot.is-missing { outline: 2px dashed rgba(240,68,56,.8); background: rgba(240,68,56,.08); }
  .screen:target .frame { box-shadow: 0 0 0 4px var(--accent), 0 18px 50px rgba(0,0,0,.16); }
  @media (max-width: 480px) { main { padding: 24px 16px; } .frame { max-width: 100%; } }
  @media print {
    @page { margin: 12mm; }
    body { background: #fff; }
    .top { position: static; background: none; border: none; }
    .top label { display: none; }
    main { display: block; padding: 0; }
    .screen { break-inside: avoid; page-break-after: always; display: flex; flex-direction: column; align-items: center; }
    .screen:last-child { page-break-after: auto; }
    .frame { box-shadow: none; border: 1px solid #ddd; }
    .hot { display: none; }
  }
</style>
</head>
<body>
<div class="top">
  <h1>${esc(opts.title)}</h1>
  <p>${esc(opts.project)}${opts.description ? ` · ${esc(opts.description)}` : ''} · ${opts.screens.length} screen${opts.screens.length === 1 ? '' : 's'} · exported ${esc(when)} UTC</p>
  <label><input type="checkbox" id="hot"> Show tap targets</label>
</div>
<main>
${screens}
</main>
<script>
  document.getElementById('hot').addEventListener('change', (e) => document.body.classList.toggle('show-hot', e.target.checked))
  document.querySelectorAll('[data-back]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); history.back() }))
</script>
</body>
</html>
`
}
