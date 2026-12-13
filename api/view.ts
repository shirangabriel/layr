/**
 * Layr share service: open a shared link.
 *
 *   /s/<id>                     → the live version's review page (vercel.json rewrites to ?id=)
 *   /s/<id>/<version>/<file>    → one of its screen images (immutable)
 *
 * No sign-in: whoever has the link can view, like "anyone with the link" in Figma.
 */
import { get } from '@vercel/blob'
import { FILE_RE, ID_RE, VERSION_RE, readJson, sharePath, type Current } from './_store.js'

const NOT_FOUND = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Link not found · Layr</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;
font:16px/1.5 system-ui,sans-serif;background:#ECECEF;color:#1A1A1C}main{max-width:420px;padding:24px;text-align:center}
h1{font-size:22px;margin:0 0 8px}p{margin:0;color:#6B6B70}</style></head><body><main>
<h1>This link isn't shared any more</h1><p>Ask whoever sent it for a new link.</p></main></body></html>`

function notFound(): Response {
  return new Response(NOT_FOUND, {
    status: 404,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  })
}

async function stream(pathname: string, headers: Record<string, string>): Promise<Response> {
  const r = await get(pathname, { access: 'private' })
  if (!r || r.statusCode !== 200 || !r.stream) return notFound()
  return new Response(r.stream, { status: 200, headers: { 'Content-Type': r.blob.contentType, ...headers } })
}

export async function GET(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams
  const id = q.get('id') ?? ''
  if (!ID_RE.test(id)) return notFound()

  const version = q.get('version')
  const file = q.get('file')
  if (version || file) {
    if (!version || !file || !VERSION_RE.test(version) || !FILE_RE.test(file) || file === 'index.html') return notFound()
    return stream(sharePath(id, `v/${version}/${file}`), {
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Robots-Tag': 'noindex',
      'X-Content-Type-Options': 'nosniff',
    })
  }

  const current = await readJson<Current>(sharePath(id, 'current.json'))
  if (!current) return notFound()
  return stream(sharePath(id, `v/${current.version}/index.html`), {
    // Republishing changes what the link shows, so browsers check back each time.
    'Cache-Control': 'no-cache',
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
    // Shared pages run in their own sandbox, apart from this site.
    'Content-Security-Policy': "sandbox allow-scripts allow-popups allow-modals; default-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
  })
}
