/** Parse Figma links: figma.com/file|design|proto/<key>/<slug>?node-id=1-2 */
export interface FigmaRef {
  fileKey: string
  /** API node id (`1:2`), when the link points at a frame or page. */
  nodeId?: string
}

export function parseFigmaUrl(input: string): FigmaRef {
  const raw = input.trim()
  // A bare file key is accepted too.
  if (/^[A-Za-z0-9]{10,}$/.test(raw)) return { fileKey: raw }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`Not a Figma link: ${input}`)
  }
  if (!/(^|\.)figma\.com$/.test(url.hostname)) throw new Error(`Not a figma.com link: ${input}`)
  const m = url.pathname.match(/^\/(?:file|design|proto|board)\/([A-Za-z0-9]+)/)
  if (!m) throw new Error(`Can't find a file key in: ${input}`)
  // Branch links: /design/<key>/branch/<branchKey>/…
  const branch = url.pathname.match(/\/branch\/([A-Za-z0-9]+)/)
  const fileKey = branch ? branch[1]! : m[1]!
  const node = url.searchParams.get('node-id')
  const nodeId = node ? decodeURIComponent(node).replace(/-/g, ':') : undefined
  return { fileKey, ...(nodeId && nodeId !== '0:1' ? { nodeId } : {}) }
}
