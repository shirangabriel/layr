/**
 * Layr share service: publish a project's review as a link (like sharing a Figma file).
 *
 *   POST   /api/share                         { title, shareId?, editKey? } → { shareId, editKey?, version, url }
 *   PUT    /api/share?id=&version=&file=      raw file body (index.html or a screen image)
 *   POST   /api/share?id=&action=publish      { version } → { url }   makes that version live
 *   DELETE /api/share?id=                     stops sharing: removes every file
 *
 * Every call needs `Authorization: Bearer <LAYR_SHARE_TOKEN>`; calls on an existing share also
 * need `X-Layr-Edit-Key` (returned once, when the share is created). The link is /s/<id>.
 */
import { del, list, put } from '@vercel/blob'
import {
  FILE_RE,
  ID_RE,
  VERSION_RE,
  checkEditKey,
  checkPublisher,
  hashKey,
  json,
  newEditKey,
  newId,
  newVersion,
  sharePath,
  writeJson,
  type Current,
  type Owner,
} from './_store.js'

const TYPES = new Set(['text/html', 'image/png', 'image/jpeg', 'image/webp'])
/** Vercel Functions take request bodies up to 4.5 MB. */
const MAX_FILE = 4_400_000

function publicBase(req: Request): string {
  return (process.env.LAYR_SHARE_PUBLIC_URL || new URL(req.url).origin).replace(/\/$/, '')
}

async function deleteVersions(id: string, keep: string | null) {
  let cursor: string | undefined
  do {
    const page = await list({ prefix: sharePath(id, keep === null ? '' : 'v/'), cursor, limit: 1000 })
    const stale = page.blobs
      .map((b) => b.pathname)
      .filter((p) => keep === null || !p.startsWith(sharePath(id, `v/${keep}/`)))
    if (stale.length) await del(stale)
    cursor = page.hasMore ? page.cursor : undefined
  } while (cursor)
}

export async function POST(req: Request): Promise<Response> {
  const denied = checkPublisher(req)
  if (denied) return denied
  const url = new URL(req.url)
  const id = url.searchParams.get('id')

  // Publish a version that has been uploaded.
  if (id && url.searchParams.get('action') === 'publish') {
    if (!ID_RE.test(id)) return json(400, { error: 'Bad share id' })
    const owner = await checkEditKey(id, req.headers.get('x-layr-edit-key'))
    if (owner instanceof Response) return owner
    const { version, title } = (await req.json().catch(() => ({}))) as { version?: string; title?: string }
    if (!version || !VERSION_RE.test(version)) return json(400, { error: 'Bad version' })
    const files = await list({ prefix: sharePath(id, `v/${version}/index.html`), limit: 1 })
    if (!files.blobs.length) return json(409, { error: 'Upload index.html before publishing' })
    const current: Current = { version, publishedAt: new Date().toISOString(), title: title || owner.title }
    await writeJson(sharePath(id, 'current.json'), current)
    await deleteVersions(id, version)
    return json(200, { url: `${publicBase(req)}/s/${id}`, version })
  }

  // Start a version: a new share, or a new version of one this caller owns.
  const body = (await req.json().catch(() => ({}))) as { title?: string; shareId?: string; editKey?: string }
  const title = String(body.title ?? 'Layr project').slice(0, 200)
  let shareId = body.shareId
  let editKey: string | undefined
  if (shareId) {
    if (!ID_RE.test(shareId)) return json(400, { error: 'Bad share id' })
    const owner = await checkEditKey(shareId, body.editKey ?? null)
    if (owner instanceof Response) return owner
  } else {
    shareId = newId()
    editKey = newEditKey()
    const owner: Owner = { editKeyHash: hashKey(editKey), title, createdAt: new Date().toISOString() }
    await writeJson(sharePath(shareId, 'owner.json'), owner)
  }
  return json(200, { shareId, ...(editKey ? { editKey } : {}), version: newVersion(), url: `${publicBase(req)}/s/${shareId}` })
}

export async function PUT(req: Request): Promise<Response> {
  const denied = checkPublisher(req)
  if (denied) return denied
  const url = new URL(req.url)
  const id = url.searchParams.get('id') ?? ''
  const version = url.searchParams.get('version') ?? ''
  const file = url.searchParams.get('file') ?? ''
  if (!ID_RE.test(id) || !VERSION_RE.test(version) || !FILE_RE.test(file)) return json(400, { error: 'Bad id, version or file' })
  const owner = await checkEditKey(id, req.headers.get('x-layr-edit-key'))
  if (owner instanceof Response) return owner
  const type = (req.headers.get('content-type') ?? '').split(';')[0]!.trim()
  if (!TYPES.has(type)) return json(415, { error: `Unsupported file type: ${type || 'none'}` })
  const data = await req.arrayBuffer()
  if (data.byteLength > MAX_FILE) return json(413, { error: `${file} is over 4.4 MB` })
  await put(sharePath(id, `v/${version}/${file}`), Buffer.from(data), {
    access: 'private',
    contentType: type,
    allowOverwrite: true,
    addRandomSuffix: false,
  })
  return json(200, { ok: true })
}

export async function DELETE(req: Request): Promise<Response> {
  const denied = checkPublisher(req)
  if (denied) return denied
  const id = new URL(req.url).searchParams.get('id') ?? ''
  if (!ID_RE.test(id)) return json(400, { error: 'Bad share id' })
  const owner = await checkEditKey(id, req.headers.get('x-layr-edit-key'))
  if (owner instanceof Response) return owner
  await deleteVersions(id, null)
  return json(200, { ok: true })
}
