/**
 * Layr share service: storage helpers (Vercel Blob, private store).
 *
 *   shares/<id>/owner.json            { editKeyHash, title, createdAt }
 *   shares/<id>/current.json          { version, publishedAt, title }
 *   shares/<id>/v/<version>/<file>    index.html + screen images of one published version
 *
 * Files under api/ starting with "_" are not deployed as functions.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { get, put } from '@vercel/blob'

export const ID_RE = /^[A-Za-z0-9]{10,32}$/
export const VERSION_RE = /^[a-z0-9]{4,20}$/
export const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/

export type Owner = { editKeyHash: string; title: string; createdAt: string }
export type Current = { version: string; publishedAt: string; title: string }

export const sharePath = (id: string, rest: string) => `shares/${id}/${rest}`

export function newId(): string {
  // 12 base62 characters (~71 bits): unguessable, short enough to read out.
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = randomBytes(12)
  return Array.from(bytes, (b) => alphabet[b % 62]).join('')
}

export const newEditKey = () => randomBytes(32).toString('base64url')
export const newVersion = () => Date.now().toString(36)
export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex')

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export async function readJson<T>(pathname: string): Promise<T | null> {
  const r = await get(pathname, { access: 'private', useCache: false })
  if (!r || r.statusCode !== 200 || !r.stream) return null
  return JSON.parse(await new Response(r.stream).text()) as T
}

export async function writeJson(pathname: string, body: unknown) {
  await put(pathname, JSON.stringify(body), {
    access: 'private',
    contentType: 'application/json',
    allowOverwrite: true,
    addRandomSuffix: false,
  })
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

/** Publishing needs the service token (LAYR_SHARE_TOKEN); viewing a link does not. */
export function checkPublisher(req: Request): Response | null {
  const expected = process.env.LAYR_SHARE_TOKEN
  if (!expected) return json(503, { error: 'Sharing is not set up on this server (LAYR_SHARE_TOKEN is missing).' })
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!got || !safeEqual(got, expected)) return json(401, { error: 'Invalid share token' })
  return null
}

/** The edit key proves the caller created this share; only its hash is stored. */
export async function checkEditKey(id: string, key: string | null): Promise<Response | Owner> {
  const owner = await readJson<Owner>(sharePath(id, 'owner.json'))
  if (!owner) return json(404, { error: `Share not found: ${id}` })
  if (!key || !safeEqual(hashKey(key), owner.editKeyHash)) return json(403, { error: 'Wrong edit key for this share' })
  return owner
}
