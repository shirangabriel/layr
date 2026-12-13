/**
 * Share a project by link (like Figma's "Copy link"): the review export of the active project is
 * published to a Layr share service, which gives it a unique URL (`<service>/s/<id>`). Sharing
 * again updates the same link. The service lives in this repo's `api/` (deployed to Vercel).
 *
 *   GET    /api/v1/share                 → { configured, service, share: { url, scope, changed, ... } | null }
 *   POST   /api/v1/share                 { journeyId?, pageId?, fullLength?, scale? } → { url, screens, ... }
 *                                         (no scope: the link's last one, else the open page)
 *   DELETE /api/v1/share                 stops sharing the active project (the link shows "not found")
 *   POST   /api/v1/share/setup           { url, token } → writes ~/.layr/share.json
 *
 * Service config: LAYR_SHARE_URL + LAYR_SHARE_TOKEN, else ~/.layr/share.json ({ url, token }).
 * Per project: <workspace>/.layr/state/shares.json holds the share id and its edit key (gitignored:
 * whoever holds the edit key can replace what the link shows).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Connect } from 'vite'
import type { ServerResponse } from 'node:http'

export type ShareServiceConfig = { url: string; token: string }
/** What a link shows: one journey, or one page. */
export type ShareScope = { journeyId: string } | { pageId: string }
export type ShareRecord = {
  shareId: string
  editKey: string
  url: string
  sharedAt: string
  screens: number
  title: string
  /** Remembered so Publish updates the link with the same scope. */
  scope?: ShareScope
  /** Fingerprint of the design when it was published; a different one means unpublished changes. */
  fingerprint?: string
}

const configPath = () => path.join(os.homedir(), '.layr', 'share.json')

export function loadShareConfig(): ShareServiceConfig | null {
  const envUrl = process.env.LAYR_SHARE_URL
  const envToken = process.env.LAYR_SHARE_TOKEN
  let file: Partial<ShareServiceConfig> = {}
  try {
    file = JSON.parse(fs.readFileSync(configPath(), 'utf8')) as Partial<ShareServiceConfig>
  } catch {
    // not set up
  }
  const url = (envUrl || file.url || '').replace(/\/$/, '')
  const token = envToken || file.token || ''
  return url && token ? { url, token } : null
}

export function saveShareConfig(cfg: ShareServiceConfig) {
  const url = new URL(cfg.url)
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('The share service URL must use https')
  }
  fs.mkdirSync(path.dirname(configPath()), { recursive: true })
  fs.writeFileSync(configPath(), `${JSON.stringify({ url: url.origin, token: cfg.token }, null, 2)}\n`, { mode: 0o600 })
}

function recordsPath(stateDir: string) {
  return path.join(stateDir, 'shares.json')
}

function readRecords(stateDir: string): Record<string, ShareRecord> {
  try {
    return JSON.parse(fs.readFileSync(recordsPath(stateDir), 'utf8')) as Record<string, ShareRecord>
  } catch {
    return {}
  }
}

function writeRecords(stateDir: string, records: Record<string, ShareRecord>) {
  fs.mkdirSync(stateDir, { recursive: true })
  fs.writeFileSync(recordsPath(stateDir), `${JSON.stringify(records, null, 2)}\n`, { mode: 0o600 })
}

/** What callers see: never the edit key. */
const publicRecord = (r: ShareRecord | undefined) =>
  r ? { url: r.url, shareId: r.shareId, sharedAt: r.sharedAt, screens: r.screens, title: r.title, scope: r.scope ?? null } : null

const readJsonFile = (file: string): unknown => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

/**
 * Fingerprint of everything a shared link shows: the scene (not which page the canvas has open),
 * the theme and tokens, and the uploaded assets. Cheap enough to compute on every status read.
 */
export function designFingerprint(projectDir: string): string {
  const h = crypto.createHash('sha256')
  const scene = readJsonFile(path.join(projectDir, 'scene.json')) as Record<string, unknown> | null
  if (scene) {
    const { activePageId: _ignored, ...rest } = scene
    h.update(JSON.stringify(rest))
  }
  const meta = readJsonFile(path.join(projectDir, 'project.json')) as Record<string, unknown> | null
  if (meta) h.update(JSON.stringify([meta.platforms, meta.activePlatform, meta.fidelity, meta.theme, meta.review]))
  h.update(JSON.stringify(readJsonFile(path.join(projectDir, 'tokens.json'))))
  try {
    const assets = path.join(projectDir, 'assets')
    for (const name of fs.readdirSync(assets).sort()) {
      const st = fs.statSync(path.join(assets, name))
      h.update(`${name}:${st.size}:${st.mtimeMs}`)
    }
  } catch {
    // no assets
  }
  return h.digest('hex').slice(0, 16)
}

/** The scope to publish: what the caller asked for, else what the link showed last, else the open page. */
function resolveScope(projectDir: string, opts: { journeyId?: string; pageId?: string }, prior?: ShareRecord): ShareScope | null {
  if (opts.journeyId) return { journeyId: opts.journeyId }
  if (opts.pageId) return { pageId: opts.pageId }
  if (prior?.scope) return prior.scope
  const scene = readJsonFile(path.join(projectDir, 'scene.json')) as { activePageId?: string } | null
  return scene?.activePageId ? { pageId: scene.activePageId } : null
}

/** Status of the active project's link, with whether the design changed since it was published. */
function shareStatus(ctx: ShareContext) {
  const project = ctx.activeProject()
  const cfg = loadShareConfig()
  const record = project ? readRecords(ctx.stateDir)[project.id] : undefined
  // A link whose first upload never finished isn't shared yet.
  const shared = record?.sharedAt ? record : undefined
  return {
    configured: Boolean(cfg),
    service: cfg?.url ?? null,
    share: shared
      ? { ...publicRecord(shared)!, changed: !shared.fingerprint || shared.fingerprint !== designFingerprint(project!.dir) }
      : null,
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function readBody(req: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (c) => (data += c))
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

async function service<T>(cfg: ShareServiceConfig, method: string, pathAndQuery: string, init: { editKey?: string; body?: string | Uint8Array<ArrayBuffer>; type?: string } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${cfg.url}${pathAndQuery}`, {
      method,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        ...(init.editKey ? { 'X-Layr-Edit-Key': init.editKey } : {}),
        ...(init.type ? { 'Content-Type': init.type } : {}),
      },
      body: init.body,
    })
  } catch {
    throw new Error(`Can't reach the share service at ${cfg.url}`)
  }
  const text = await res.text()
  if (!res.ok) {
    let msg = text
    try {
      msg = (JSON.parse(text) as { error?: string }).error ?? text
    } catch {
      // plain text
    }
    throw Object.assign(new Error(`Share service: ${msg}`), { status: res.status === 401 ? 401 : 502 })
  }
  return JSON.parse(text) as T
}

/** Upload with a few requests in flight. */
async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  const queue = [...items]
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift()!)
  }))
}

export type ShareContext = {
  stateDir: string
  activeProject: () => { id: string; name: string; dir: string } | null
  /** Base URL of this Layr server, for fetching its own review export. */
  selfUrl: () => string
}

async function shareActive(ctx: ShareContext, opts: { journeyId?: string; pageId?: string; fullLength?: boolean; scale?: number }) {
  const cfg = loadShareConfig()
  if (!cfg) throw Object.assign(new Error('Sharing is not set up. Run: layr share setup --url <share service> --token <token>'), { status: 412 })
  const project = ctx.activeProject()
  if (!project) throw Object.assign(new Error('No active project'), { status: 404 })

  const records = readRecords(ctx.stateDir)
  const prior = records[project.id]
  const scope = resolveScope(project.dir, opts, prior)
  // Taken before rendering: edits made while publishing count as unpublished.
  const fingerprint = designFingerprint(project.dir)

  // 1. The review export, rendered by the open canvas.
  const q = new URLSearchParams({ scale: String(opts.scale ?? 2) })
  if (scope && 'journeyId' in scope) q.set('journey', scope.journeyId)
  else if (scope) q.set('pageId', scope.pageId)
  if (opts.fullLength !== false) q.set('fullLength', '1')
  const exp = await fetch(`${ctx.selfUrl()}/api/v1/export/review.html?${q}`)
  if (!exp.ok) {
    const err = (await exp.json().catch(() => ({}))) as { error?: string }
    throw Object.assign(new Error(err.error ?? `Review export failed (${exp.status})`), { status: exp.status })
  }
  let html = await exp.text()

  // 2. A new version of this project's link (or a new link).
  const start = await service<{ shareId: string; editKey?: string; version: string; url: string }>(cfg, 'POST', '/api/share', {
    type: 'application/json',
    body: JSON.stringify({ title: project.name, ...(prior ? { shareId: prior.shareId, editKey: prior.editKey } : {}) }),
  })
  const editKey = start.editKey ?? prior?.editKey
  if (!editKey) throw new Error('Share service returned no edit key')
  // Keep the key as soon as the link exists, so a failed upload can be retried on the same link.
  if (!prior) {
    records[project.id] = { shareId: start.shareId, editKey, url: start.url, sharedAt: '', screens: 0, title: project.name }
    writeRecords(ctx.stateDir, records)
  }

  // 3. Screens become files next to the page instead of inline data (smaller page, under upload limits).
  const files: { name: string; type: string; data: Buffer }[] = []
  html = html.replace(/src="data:(image\/(?:png|jpeg|webp));base64,([^"]+)"/g, (_m, type: string, b64: string) => {
    const name = `${files.length + 1}.${type.split('/')[1] === 'jpeg' ? 'jpg' : type.split('/')[1]}`
    files.push({ name, type, data: Buffer.from(b64, 'base64') })
    return `src="/s/${start.shareId}/${start.version}/${name}" loading="lazy"`
  })
  html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex, nofollow">')
  const put = (name: string, type: string, body: Buffer) =>
    service(cfg, 'PUT', `/api/share?id=${start.shareId}&version=${start.version}&file=${encodeURIComponent(name)}`, {
      editKey,
      type,
      body: new Uint8Array(body),
    })
  await pool(files, 4, async (f) => void (await put(f.name, f.type, f.data)))
  await put('index.html', 'text/html', Buffer.from(html, 'utf8'))

  // 4. Go live.
  const live = await service<{ url: string }>(cfg, 'POST', `/api/share?id=${start.shareId}&action=publish`, {
    editKey,
    type: 'application/json',
    body: JSON.stringify({ version: start.version, title: project.name }),
  })
  const record: ShareRecord = {
    shareId: start.shareId,
    editKey,
    url: live.url,
    sharedAt: new Date().toISOString(),
    screens: files.length,
    title: project.name,
    ...(scope ? { scope } : {}),
    fingerprint,
  }
  records[project.id] = record
  writeRecords(ctx.stateDir, records)
  return { ...publicRecord(record)!, updated: Boolean(prior?.sharedAt), bytes: html.length + files.reduce((n, f) => n + f.data.length, 0) }
}

async function stopSharing(ctx: ShareContext) {
  const cfg = loadShareConfig()
  const project = ctx.activeProject()
  if (!cfg || !project) throw Object.assign(new Error('Nothing is shared'), { status: 404 })
  const records = readRecords(ctx.stateDir)
  const r = records[project.id]
  if (!r) throw Object.assign(new Error('This project is not shared'), { status: 404 })
  await service(cfg, 'DELETE', `/api/share?id=${r.shareId}`, { editKey: r.editKey })
  delete records[project.id]
  writeRecords(ctx.stateDir, records)
  return { ok: true, url: r.url }
}

/** Handles /api/v1/share routes; returns false when the path isn't one. */
export function handleShareRoute(req: Connect.IncomingMessage, res: ServerResponse, pathOnly: string, ctx: ShareContext): boolean {
  if (pathOnly !== '/api/v1/share' && pathOnly !== '/api/v1/share/setup') return false
  const fail = (err: unknown) =>
    sendJson(res, (err as { status?: number }).status ?? 500, { error: err instanceof Error ? err.message : String(err) })

  if (pathOnly === '/api/v1/share/setup') {
    if (req.method !== 'POST') return (sendJson(res, 405, { error: 'POST only' }), true)
    void readBody(req)
      .then((raw) => {
        const { url, token } = JSON.parse(raw || '{}') as Partial<ShareServiceConfig>
        if (!url || !token) throw Object.assign(new Error('url and token are required'), { status: 400 })
        saveShareConfig({ url, token })
        sendJson(res, 200, { ok: true, service: new URL(url).origin })
      })
      .catch(fail)
    return true
  }

  if (req.method === 'GET') {
    sendJson(res, 200, shareStatus(ctx))
    return true
  }
  if (req.method === 'POST') {
    void readBody(req)
      .then((raw) => shareActive(ctx, JSON.parse(raw || '{}') as Parameters<typeof shareActive>[1]))
      .then((r) => sendJson(res, 200, r))
      .catch(fail)
    return true
  }
  if (req.method === 'DELETE') {
    void stopSharing(ctx).then((r) => sendJson(res, 200, r)).catch(fail)
    return true
  }
  sendJson(res, 405, { error: 'Method not allowed' })
  return true
}
