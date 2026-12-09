/**
 * Preview on a real device: the phone opens `/preview?screen=<id>&t=<token>` over the local
 * network (QR code on the canvas). Requests from other machines are read-only and need the
 * token, given once in the link and kept in a cookie, so other people on the Wi-Fi can't read
 * or change the design.
 *
 * GET /api/v1/preview/link[?screenId=]  (this machine only)
 *   → { lan: boolean, port, urls: string[], path }
 */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import os from 'node:os'
import path from 'node:path'

const COOKIE = 'layr_preview'

/** What the preview page reads. Everything else under /api stays on this machine. */
const REMOTE_API = [/^\/api\/scene$/, /^\/api\/scene\/revision$/, /^\/api\/projects$/, /^\/api\/projects\/tokens$/, /^\/api\/v1\/assets(\/|$)/]

/** One token per workspace, kept across restarts so a phone's home-screen link keeps working. */
export function loadPreviewToken(stateDir: string): string {
  const file = path.join(stateDir, 'preview-token')
  try {
    const t = fs.readFileSync(file, 'utf8').trim()
    if (/^[a-f0-9]{32}$/.test(t)) return t
  } catch {
    // first run
  }
  const t = randomBytes(16).toString('hex')
  fs.mkdirSync(stateDir, { recursive: true })
  fs.writeFileSync(file, t, { mode: 0o600 })
  return t
}

export function isLoopback(addr: string | undefined): boolean {
  if (!addr) return false
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1' || addr.startsWith('127.')
}

/** This machine's IPv4 addresses a phone on the same network can reach. */
export function lanAddresses(): string[] {
  const out: string[] = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list ?? []) {
      if (i.family === 'IPv4' && !i.internal) out.push(i.address)
    }
  }
  return out
}

/** Whether the dev server listens beyond loopback (`layr start --lan`, `vite --host`). */
export function listensOnLan(host: string | boolean | undefined): boolean {
  if (host === true) return true
  if (typeof host !== 'string') return false
  return host !== 'localhost' && !isLoopback(host)
}

function sameToken(a: string | undefined | null, token: string): boolean {
  if (!a || a.length !== token.length) return false
  return timingSafeEqual(Buffer.from(a), Buffer.from(token))
}

function cookieToken(req: IncomingMessage): string | undefined {
  const raw = req.headers.cookie
  if (!raw) return undefined
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === COOKIE) return v.join('=')
  }
  return undefined
}

/**
 * Connect middleware, mounted before everything else. Requests from this machine pass;
 * from elsewhere they need the token and may only read what the preview page needs.
 */
export function createPreviewGuard(token: string) {
  // One line per device in the terminal, so "it doesn't open on my phone" can be told apart from
  // "it never reached Layr" (wrong network) and "it was refused" (no token).
  const seen = new Set<string>()
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const addr = req.socket.remoteAddress
    if (isLoopback(addr)) return next()
    const [pathOnly, query = ''] = (req.url ?? '').split('?')
    const fromLink = new URLSearchParams(query).get('t')
    const ok = sameToken(fromLink, token) || sameToken(cookieToken(req), token)
    const device = `${addr} ${String(req.headers['user-agent'] ?? '').match(/\(([^)]*)\)/)?.[1] ?? ''}`
    if (ok && !seen.has(device)) {
      seen.add(device)
      console.info(`[layr] device preview opened from ${device}`)
    }
    const deny = (status: number, msg: string) => {
      console.info(`[layr] device preview refused ${req.method} ${pathOnly} from ${device}: ${msg}`)
      res.statusCode = status
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      res.end(msg)
    }
    if (!ok) return deny(403, 'Layr: scan the QR code on the canvas (Preview on device) to open this preview.')
    if (req.method !== 'GET' && req.method !== 'HEAD') return deny(403, 'Layr: the device preview is read-only.')
    if (pathOnly!.startsWith('/api/') && !REMOTE_API.some((re) => re.test(pathOnly!))) {
      return deny(403, 'Layr: not available from another device.')
    }
    if (sameToken(fromLink, token)) {
      res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`)
    }
    // The canvas itself stays on this machine: send other devices to the preview.
    if (pathOnly === '/' && req.method === 'GET') {
      res.statusCode = 302
      res.setHeader('Location', '/preview')
      res.end()
      return
    }
    next()
  }
}

export function previewPath(token: string, screenId?: string | null): string {
  const q = new URLSearchParams()
  if (screenId) q.set('screen', screenId)
  q.set('t', token)
  return `/preview?${q.toString()}`
}

/** `GET /api/v1/preview/link`: the URLs to open on a phone. Local only (the guard blocks it remotely). */
export function handlePreviewLink(
  req: IncomingMessage,
  res: ServerResponse,
  pathOnly: string,
  query: string,
  opts: { token: string; port: () => number | undefined; host: () => string | boolean | undefined },
): boolean {
  if (pathOnly !== '/api/v1/preview/link' || req.method !== 'GET') return false
  const screenId = new URLSearchParams(query).get('screenId')
  const port = opts.port()
  const lan = listensOnLan(opts.host())
  const p = previewPath(opts.token, screenId)
  const hosts = lan ? lanAddresses() : []
  res.setHeader('Content-Type', 'application/json')
  res.end(
    JSON.stringify({
      lan,
      port,
      path: p,
      urls: hosts.map((h) => `http://${h}:${port}${p}`),
      hint: lan
        ? hosts.length
          ? 'Open on a phone on the same Wi-Fi.'
          : 'No network connection found: join a Wi-Fi network shared with the phone.'
        : 'The canvas only listens on this computer. Restart with `layr start --lan` to preview on a phone.',
    }),
  )
  return true
}
