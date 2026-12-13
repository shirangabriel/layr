/**
 * The active project's share link, as the toolbar's Publish button and the Share dialog see it:
 * whether it exists, which scope it shows, and whether the design changed since it was published.
 * Re-reads after edits (debounced) and when the window regains focus (agents edit files too).
 */
import { useCallback, useEffect, useRef, useState } from 'react'

export type ShareScope = { journeyId: string } | { pageId: string }

export interface ShareInfo {
  url: string
  sharedAt: string
  screens: number
  title: string
  scope: ShareScope | null
  /** The design changed since the link was last published. */
  changed?: boolean
}

export interface ShareStatus {
  configured: boolean
  service: string | null
  share: ShareInfo | null
}

export async function shareCall<T>(method: string, body?: unknown): Promise<T> {
  const r = await fetch('/api/v1/share', {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = (await r.json().catch(() => ({}))) as T & { error?: string }
  if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`)
  return data
}

/** `scene` and `project` are only change signals: a new object means the design may have changed. */
export function useShare(projectId: string | undefined, scene: unknown, project: unknown) {
  const [status, setStatus] = useState<ShareStatus | null>(null)
  const [publishing, setPublishing] = useState(false)
  const seq = useRef(0)

  const refresh = useCallback(() => {
    if (!projectId) return setStatus(null)
    const n = ++seq.current
    shareCall<ShareStatus>('GET')
      .then((s) => n === seq.current && setStatus(s))
      .catch(() => {})
  }, [projectId])

  // Debounced: the scene changes on every edit, the scene file a moment later.
  useEffect(() => {
    const t = window.setTimeout(refresh, 700)
    return () => window.clearTimeout(t)
  }, [refresh, scene, project])

  useEffect(() => {
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  /** Publishes the latest design to the link (its scope unless one is given). */
  const publish = useCallback(
    async (scope?: ShareScope) => {
      setPublishing(true)
      try {
        const share = await shareCall<ShareInfo & { updated: boolean }>('POST', scope ?? {})
        refresh()
        return share
      } finally {
        setPublishing(false)
      }
    },
    [refresh],
  )

  return { status, refresh, publish, publishing }
}
