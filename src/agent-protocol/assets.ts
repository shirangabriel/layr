/**
 * Project assets: SVG icons, illustrations and sample photos stored with the project
 * (`.layr/projects/<id>/assets/`). Nodes reference them as `asset:<name>` (Image.src,
 * Avatar.src, PhotoTile.src, and any icon prop for an SVG glyph).
 *
 *   GET    /api/v1/assets              → { assets: [{ name, ref, url, type, size }] }
 *   POST   /api/v1/assets?name=<file>  raw body (image/svg+xml, image/png, image/jpeg, image/webp, image/gif)
 *   GET    /api/v1/assets/<name>       the file
 *   DELETE /api/v1/assets/<name>
 */
import fs from 'node:fs'
import path from 'node:path'
import type { ServerResponse } from 'node:http'
import type { Connect } from 'vite'

export const ASSET_PREFIX = 'asset:'
const MAX_BYTES = 10 * 1024 * 1024
const TYPES: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

export interface AssetInfo {
  name: string
  ref: string
  url: string
  type: string
  size: number
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

/** Lowercase file name of [a-z0-9._-], keeping a known image extension; throws otherwise. */
export function safeAssetName(raw: string): string {
  const base = path.basename(raw.trim()).toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9._-]/g, '')
  const ext = path.extname(base)
  if (!TYPES[ext]) throw new Error(`Asset must be ${Object.keys(TYPES).join(', ')} (got "${raw}")`)
  const stem = base.slice(0, -ext.length).replace(/^[.-]+/, '').slice(0, 64)
  if (!stem) throw new Error(`Asset name is empty after cleaning: "${raw}"`)
  return stem + ext
}

export function listAssets(dir: string | null): AssetInfo[] {
  if (!dir || !fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && TYPES[path.extname(d.name).toLowerCase()])
    .map((d) => ({
      name: d.name,
      ref: `${ASSET_PREFIX}${d.name}`,
      url: `/api/v1/assets/${encodeURIComponent(d.name)}`,
      type: TYPES[path.extname(d.name).toLowerCase()]!,
      size: fs.statSync(path.join(dir, d.name)).size,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Reject content that doesn't look like its extension (and scriptable SVG). */
function checkContent(name: string, body: Buffer) {
  const ext = path.extname(name)
  const head = body.subarray(0, 512).toString('latin1')
  const ok =
    ext === '.svg' ? /<svg[\s>]/i.test(body.toString('utf8', 0, Math.min(body.length, 4096)))
    : ext === '.png' ? body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    : ext === '.jpg' || ext === '.jpeg' ? body[0] === 0xff && body[1] === 0xd8
    : ext === '.gif' ? head.startsWith('GIF8')
    : ext === '.webp' ? head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP'
    : false
  if (!ok) throw new Error(`${name}: content isn't a valid ${ext.slice(1)} file`)
  if (ext === '.svg' && /<script|\son[a-z]+\s*=|javascript:/i.test(body.toString('utf8'))) {
    throw new Error(`${name}: SVG with scripts or event handlers isn't allowed`)
  }
}

function readRaw(req: Connect.IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > limit) {
        reject(new Error(`Asset is larger than ${limit / 1024 / 1024} MB`))
        req.destroy()
      } else chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/** Handles asset routes for the active project (`dir()`); returns false when the path isn't one. */
export function handleAssetRoute(
  req: Connect.IncomingMessage,
  res: ServerResponse,
  pathOnly: string,
  query: string,
  dir: () => string | null,
  onChange: () => void,
): boolean {
  if (pathOnly === '/api/v1/assets') {
    if (req.method === 'GET') {
      sendJson(res, 200, { assets: listAssets(dir()) })
      return true
    }
    if (req.method === 'POST') {
      void (async () => {
        try {
          const d = dir()
          if (!d) throw new Error('No active project')
          const name = safeAssetName(new URLSearchParams(query).get('name') ?? '')
          const body = await readRaw(req, MAX_BYTES)
          if (!body.length) throw new Error('Empty body: send the file bytes')
          checkContent(name, body)
          fs.mkdirSync(d, { recursive: true })
          fs.writeFileSync(path.join(d, name), body)
          onChange()
          sendJson(res, 200, { ok: true, asset: listAssets(d).find((a) => a.name === name) })
        } catch (err) {
          if (!res.headersSent) sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) })
        }
      })()
      return true
    }
    return false
  }
  const one = pathOnly.match(/^\/api\/v1\/assets\/([^/]+)$/)
  if (!one) return false
  let name: string
  try {
    name = safeAssetName(decodeURIComponent(one[1]!))
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) })
    return true
  }
  const d = dir()
  const file = d ? path.join(d, name) : null
  if (!file || !fs.existsSync(file)) {
    sendJson(res, 404, { error: `Asset not found: ${name}` })
    return true
  }
  if (req.method === 'GET') {
    res.statusCode = 200
    res.setHeader('Content-Type', TYPES[path.extname(name)]!)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
    res.setHeader('Cache-Control', 'no-cache')
    res.end(fs.readFileSync(file))
    return true
  }
  if (req.method === 'DELETE') {
    fs.rmSync(file)
    onChange()
    sendJson(res, 200, { ok: true })
    return true
  }
  return false
}
