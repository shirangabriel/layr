import { randomUUID } from 'node:crypto'
import type { Connect } from 'vite'
import type { ServerResponse } from 'node:http'
import type { Scene } from '../scene/types.js'
import type { TargetPlatform } from '../projects/types.js'
import { publishEvent, sseClientCount } from './sse.js'
import { buildReviewHtml, type ReviewScreen } from './review-html.js'

const TIMEOUT_MS = 15_000
/** A review export captures every screen of a page or journey one by one. */
const REVIEW_TIMEOUT_MS = 90_000

type Pending = {
  res: ServerResponse
  timer: ReturnType<typeof setTimeout>
  /** SSE clients when asked: every open canvas tab answers, so errors wait for the rest. */
  expected: number
  errors: string[]
  /** Review export: the canvas replies with JSON screens; the server answers with HTML. */
  review?: { project: string; title: string; description?: string; positions?: Record<string, { x: number; y: number }>; flow?: boolean }
}

const pending = new Map<string, Pending>()

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function readRaw(req: Connect.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function httpError(message: string, status: number) {
  return Object.assign(new Error(message), { status })
}

/** Resolve which screens a render request covers; throws with an HTTP status. */
function resolveScreens(
  scene: Scene,
  pathOnly: string,
  params: URLSearchParams,
): string[] {
  const single = pathOnly.match(/^\/api\/v1\/screens\/([^/]+)\/render\.png$/)
  const journeyId = params.get('journey')
  const listed = params.get('screens')
  const pageId = params.get('pageId')
  let ids: string[]
  if (single) ids = [decodeURIComponent(single[1]!)]
  else if (pageId && !listed && !journeyId) {
    if (!scene.pages.some((p) => p.id === pageId)) throw httpError(`Page not found: ${pageId}`, 404)
    ids = scene.screens.filter((s) => s.pageId === pageId).map((s) => s.id)
  }
  else if (journeyId) {
    const journey = scene.journeys?.find((j) => j.id === journeyId)
    if (!journey) throw httpError(`Journey not found: ${journeyId}`, 404)
    ids = journey.steps
  } else if (listed) {
    ids = listed.split(',').map((s) => s.trim()).filter(Boolean)
  } else {
    ids = scene.screens.filter((s) => s.pageId === scene.activePageId).map((s) => s.id)
  }
  ids = [...new Set(ids)]
  const missing = ids.filter((id) => !scene.screens.some((s) => s.id === id))
  if (missing.length) throw httpError(`Screen not found: ${missing.join(', ')}`, 404)
  if (!ids.length) throw httpError('No screens to render', 404)
  return ids
}

/** A canvas error: 409 when the screen is on another page ("switch with ..."), else 500. */
function sendRenderError(res: ServerResponse, error: string) {
  sendJson(res, /switch with/.test(error) ? 409 : 500, { error })
}

export type RenderLayout = { platform: TargetPlatform; orientation: 'portrait' | 'landscape' }

/** `layout=web`, `mobile:landscape`…; null = whatever the canvas shows. Throws 400 when invalid. */
function parseLayout(raw: string | null, platforms: TargetPlatform[]): RenderLayout | null {
  if (!raw) return null
  const m = raw.match(/^(mobile|web|desktop)(?::(portrait|landscape))?$/)
  if (!m) throw httpError(`layout must be a platform or platform:orientation (e.g. "web", "mobile:landscape"), got "${raw}"`, 400)
  const platform = m[1] as TargetPlatform
  const orientation = (m[2] ?? 'portrait') as RenderLayout['orientation']
  if (!platforms.includes(platform)) throw httpError(`This project doesn't target ${platform} (targets: ${platforms.join(', ')})`, 400)
  if (platform !== 'mobile' && orientation === 'landscape') throw httpError('Only mobile has a landscape layout', 400)
  return { platform, orientation }
}

export type RenderItem = { screenId: string; state: string }

/**
 * `state=<name>` renders that screen state (every listed screen must have it, or `default`);
 * `state=all` renders each screen's default and every state, side by side. Null = no state asked.
 */
function resolveStates(scene: Scene, screenIds: string[], raw: string | null): RenderItem[] | null {
  if (!raw) return null
  const items: RenderItem[] = []
  for (const id of screenIds) {
    const states = scene.screens.find((s) => s.id === id)?.states ?? []
    if (raw === 'all') {
      items.push({ screenId: id, state: 'default' }, ...states.map((st) => ({ screenId: id, state: st.name })))
    } else if (raw === 'default' || states.some((st) => st.name === raw)) {
      items.push({ screenId: id, state: raw })
    } else {
      throw httpError(`Screen ${id} has no state "${raw}"${states.length ? ` (states: ${states.map((st) => st.name).join(', ')})` : ''}`, 404)
    }
  }
  return items
}

/** Handles render routes; returns false when the path isn't one. */
export function handleRenderRoute(
  req: Connect.IncomingMessage,
  res: ServerResponse,
  pathOnly: string,
  query: string,
  readScene: () => Scene,
  platforms: () => TargetPlatform[],
  project: () => string = () => 'Layr',
): boolean {
  const isReview = pathOnly === '/api/v1/export/review.html'
  const isRender =
    isReview ||
    pathOnly === '/api/v1/render.png' ||
    /^\/api\/v1\/screens\/[^/]+\/render\.png$/.test(pathOnly)
  if (req.method === 'GET' && isRender) {
    try {
      const params = new URLSearchParams(query)
      const screenIds = resolveScreens(readScene(), pathOnly, params)
      const layout = parseLayout(params.get('layout'), platforms())
      const items = isReview
        ? screenIds.map((screenId) => ({ screenId, state: params.get('state') ?? 'default' }))
        : resolveStates(readScene(), screenIds, params.get('state'))
      const scene = readScene()
      const journey = scene.journeys?.find((j) => j.id === params.get('journey'))
      const page = scene.pages.find((p) => p.id === (params.get('pageId') ?? scene.activePageId))
      const review = isReview
        ? {
            project: project(),
            title: journey ? journey.name : params.get('screens') ? 'Screens' : (page?.name ?? 'Screens'),
            description: journey?.description,
            // Where the designer put each screen on the canvas: the shared page keeps that arrangement.
            // A journey is laid out as one row in step order instead.
            positions: journey ? undefined : Object.fromEntries(scene.screens.map((sc) => [sc.id, { x: sc.x, y: sc.y }])),
            flow: Boolean(journey),
          }
        : undefined
      const scale = Math.min(3, Math.max(1, Math.round(Number(params.get('scale')) || 2)))
      // Full length: the frame grows to fit its content (scroll regions expand) instead of
      // stopping at the device height.
      const fullLength = ['1', 'true'].includes(params.get('fullLength') ?? '')
      if (sseClientCount() === 0) {
        sendJson(res, 503, { error: 'Open the Layr canvas in a browser to render' })
        return true
      }
      const requestId = randomUUID()
      const timer = setTimeout(() => {
        const entry = pending.get(requestId)
        pending.delete(requestId)
        if (entry?.errors.length) sendRenderError(res, entry.errors[0]!)
        else sendJson(res, 504, { error: 'Timed out waiting for the canvas to render' })
      }, isReview ? REVIEW_TIMEOUT_MS : TIMEOUT_MS)
      pending.set(requestId, { res, timer, expected: sseClientCount(), errors: [], review })
      res.on('close', () => {
        if (pending.delete(requestId)) clearTimeout(timer)
      })
      publishEvent({
        type: 'render',
        at: new Date().toISOString(),
        data: { requestId, screenIds, scale, layout, items, fullLength, mode: isReview ? 'review' : 'png' },
      })
    } catch (err) {
      const status = (err as { status?: number }).status ?? 400
      sendJson(res, status, { error: err instanceof Error ? err.message : String(err) })
    }
    return true
  }

  const reply = pathOnly.match(/^\/api\/v1\/render\/([^/]+)$/)
  if (req.method === 'POST' && reply) {
    const requestId = decodeURIComponent(reply[1]!)
    const entry = pending.get(requestId)
    if (!entry) {
      void readRaw(req).then(() =>
        sendJson(res, 409, { error: 'Render request already answered or expired' }),
      )
      return true
    }
    const png = (req.headers['content-type'] ?? '').startsWith('image/png')
    // First PNG wins: claim it before reading the body. A tab that can't see the screen
    // (another page) must not beat one that is still capturing, so errors wait.
    if (png) {
      pending.delete(requestId)
      clearTimeout(entry.timer)
    }
    void readRaw(req)
      .then((body) => {
        if (png) {
          entry.res.statusCode = 200
          entry.res.setHeader('Content-Type', 'image/png')
          entry.res.end(body)
        } else if (pending.get(requestId) === entry) {
          const { error, screens } = JSON.parse(body.toString('utf8') || '{}') as { error?: string; screens?: ReviewScreen[] }
          if (entry.review && Array.isArray(screens)) {
            pending.delete(requestId)
            clearTimeout(entry.timer)
            entry.res.statusCode = 200
            entry.res.setHeader('Content-Type', 'text/html; charset=utf-8')
            entry.res.end(buildReviewHtml({ ...entry.review, screens }))
            sendJson(res, 200, { ok: true })
            return
          }
          entry.errors.push(error ?? 'Render failed')
          if (entry.errors.length >= entry.expected) {
            pending.delete(requestId)
            clearTimeout(entry.timer)
            sendRenderError(entry.res, entry.errors[0]!)
          }
        }
        sendJson(res, 200, { ok: true })
      })
      .catch((err) => {
        if (pending.get(requestId) === entry || png) {
          pending.delete(requestId)
          clearTimeout(entry.timer)
          sendJson(entry.res, 500, { error: String(err) })
        }
        sendJson(res, 400, { error: String(err) })
      })
    return true
  }
  return false
}
