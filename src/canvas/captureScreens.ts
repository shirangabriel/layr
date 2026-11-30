import { toCanvas } from 'html-to-image'
import type { Scene } from '../scene/types'

const GAP = 48
const BACKGROUND = '#F2F2F2'

/** Editor chrome that lives inside `.mobile-screen` and must not appear in renders. */
const CHROME = [
  'screen-insert',
  'mobile-screen-label',
  'mobile-screen-toolbar',
  'mobile-screen-empty-hint',
  'inspect-overlay',
  'layout-grid-overlay',
  'tree-overflow',
  'screen-states-bar',
  'screen-states-strip',
]

const keep = (node: HTMLElement) =>
  !(node.classList && CHROME.some((c) => node.classList.contains(c)))

const screenEl = (root: ParentNode, id: string) =>
  root.querySelector<HTMLElement>(`.mobile-screen[data-screen-id="${CSS.escape(id)}"]`)

/** Why a screen can't be captured, or null when it is in the DOM. */
function missingReason(scene: Scene, screenId: string, root: ParentNode): string | null {
  if (screenEl(root, screenId)) return null
  const screen = scene.screens.find((s) => s.id === screenId)
  const page = scene.pages.find((p) => p.id === screen?.pageId)
  if (screen && page && page.id !== scene.activePageId) {
    return `screen ${screenId} is on page ${page.name}; switch with setActivePage`
  }
  return `screen ${screenId} is not on the canvas`
}

/** Render screens at their real size (canvas zoom/pan ignored), side by side, to a PNG blob. */
export async function captureScreens(
  scene: Scene,
  screenIds: string[],
  scale: number,
  root: ParentNode = document,
): Promise<Blob> {
  for (const id of screenIds) {
    const reason = missingReason(scene, id, root)
    if (reason) throw new Error(reason)
  }
  return captureElements(screenIds.map((id) => screenEl(root, id)!), scale)
}

/** PNG of screen elements side by side (in order), without editor chrome. */
export async function captureElements(els: HTMLElement[], scale: number): Promise<Blob> {
  await document.fonts.ready

  const shots: HTMLCanvasElement[] = []
  for (const el of els) {
    // Hides node selection outlines while the clone reads computed styles.
    el.classList.add('is-rendering')
    try {
      shots.push(
        await toCanvas(el, {
          pixelRatio: scale,
          filter: keep,
          // Canvas placement, selection outline and journey dimming aren't part of the screen. Static
          // ignores every inset (the cloned computed style also carries logical inset-* longhands).
          style: { position: 'static', transform: 'none', outline: 'none', boxShadow: 'none', opacity: '1' },
        }),
      )
    } finally {
      el.classList.remove('is-rendering')
    }
  }

  const gap = GAP * scale
  const out = document.createElement('canvas')
  out.width = shots.reduce((w, c) => w + c.width, 0) + gap * (shots.length - 1)
  out.height = Math.max(...shots.map((c) => c.height))
  const ctx = out.getContext('2d')!
  ctx.fillStyle = BACKGROUND
  ctx.fillRect(0, 0, out.width, out.height)
  let x = 0
  for (const c of shots) {
    ctx.drawImage(c, x, 0)
    x += c.width + gap
  }
  return new Promise((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'),
  )
}

/** Capture and post the reply to a render request (`els`: already-mounted elements, e.g. the render stage). */
export async function answerRender(
  scene: Scene,
  req: { requestId: string; screenIds: string[]; scale: number },
  els?: HTMLElement[],
) {
  const url = `/api/v1/render/${encodeURIComponent(req.requestId)}`
  try {
    const png = els ? await captureElements(els, req.scale) : await captureScreens(scene, req.screenIds, req.scale)
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: png })
  } catch (err) {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
    }).catch(() => {})
  }
}
