/**
 * Share by link (like Figma's Share): publishes the active project's screens to the share service
 * and shows the link. Sharing again updates the same link (src/agent-protocol/share.ts).
 */
import { useEffect, useRef, useState } from 'react'
import { shareCall, type ShareScope, type ShareStatus } from './useShare'

interface Props {
  projectName: string
  pageName?: string
  activePageId: string
  journeys: { id: string; name: string }[]
  status: ShareStatus | null
  publishing: boolean
  publish: (scope?: ShareScope) => Promise<unknown>
  refresh: () => void
  onClose: () => void
}

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function ShareModal({ projectName, pageName, activePageId, journeys, status, publishing, publish: publishLink, refresh, onClose }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [stopping, setStopping] = useState(false)
  const busy = publishing ? 'publish' : stopping ? 'stop' : null
  const [error, setError] = useState<string | null>(null)
  const shared = status?.share?.scope
  // The link keeps its scope: a journey, or a page (shown as "page" when it's the open one).
  const [scope, setScope] = useState(() =>
    shared && 'journeyId' in shared ? shared.journeyId : shared && shared.pageId !== activePageId ? `page:${shared.pageId}` : 'page',
  )
  const [copied, setCopied] = useState(false)
  const [confirmStop, setConfirmStop] = useState(false)

  useEffect(refresh, [refresh])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, busy])

  const publish = () => {
    setError(null)
    const pick: ShareScope =
      scope === 'page' ? { pageId: activePageId } : scope.startsWith('page:') ? { pageId: scope.slice(5) } : { journeyId: scope }
    publishLink(pick).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }

  const stop = () => {
    setStopping(true)
    setError(null)
    shareCall('DELETE')
      .then(() => {
        setConfirmStop(false)
        refresh()
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setStopping(false))
  }

  const share = status?.share

  return (
    <div
      className="new-project-overlay"
      role="presentation"
      onPointerDown={(e) => {
        if (!busy && !panelRef.current?.contains(e.target as Node)) onClose()
      }}
    >
      <div ref={panelRef} className="new-project-modal device-preview-modal" role="dialog" aria-modal="true" aria-labelledby="share-title">
        <h2 id="share-title" className="new-project-title">
          Share “{projectName}”
        </h2>
        <p className="device-preview-sub">
          Anyone with the link can view the screens and click through the flows. No Layr needed.
        </p>

        {status && !status.configured && (
          <div className="device-preview-off">
            <p>Sharing isn't set up on this computer yet. Run once, with your share service and its token:</p>
            <code>layr share setup --url https://… --token …</code>
          </div>
        )}

        {status?.configured && (
          <>
            {share ? (
              <>
                <div className="device-preview-url">
                  <a href={share.url} target="_blank" rel="noreferrer" className="share-link">
                    {share.url.replace(/^https?:\/\//, '')}
                  </a>
                  <button
                    type="button"
                    className="new-project-btn new-project-btn-ghost"
                    onClick={() => {
                      void navigator.clipboard.writeText(share.url).then(() => {
                        setCopied(true)
                        window.setTimeout(() => setCopied(false), 1500)
                      })
                    }}
                  >
                    {copied ? 'Copied' : 'Copy link'}
                  </button>
                </div>
                <p className="device-preview-muted">
                  {share.screens} screens · published {when(share.sharedAt)}.{' '}
                  {share.changed ? (
                    <strong className="share-changed">You have changes that aren't on the link yet.</strong>
                  ) : (
                    'The link shows your latest design.'
                  )}
                </p>
              </>
            ) : (
              <p className="device-preview-muted">This project isn't shared yet.</p>
            )}

            <label className="share-scope">
              <span>Share</span>
              <select value={scope} onChange={(e) => setScope(e.target.value)} disabled={!!busy}>
                <option value="page">{pageName ? `Page: ${pageName}` : 'This page'}</option>
                {scope.startsWith('page:') && <option value={scope}>The page it shows now</option>}
                {journeys.map((j) => (
                  <option key={j.id} value={j.id}>
                    Journey: {j.name}
                  </option>
                ))}
              </select>
            </label>
            {busy === 'publish' && <p className="device-preview-muted">Rendering screens and uploading… this takes up to a minute.</p>}
          </>
        )}

        {error && <p className="new-project-error">{error}</p>}

        <div className="new-project-actions">
          {share && !confirmStop && (
            <button type="button" className="new-project-btn new-project-btn-ghost" disabled={!!busy} onClick={() => setConfirmStop(true)}>
              Stop sharing
            </button>
          )}
          {share && confirmStop && (
            <button type="button" className="new-project-btn new-project-btn-ghost share-danger" disabled={!!busy} onClick={stop}>
              {busy === 'stop' ? 'Stopping…' : 'Take the link down'}
            </button>
          )}
          <button type="button" className="new-project-btn new-project-btn-ghost" disabled={!!busy} onClick={onClose}>
            Done
          </button>
          {status?.configured && (
            <button type="button" className="new-project-btn new-project-btn-primary" disabled={!!busy} onClick={publish}>
              {busy === 'publish' ? 'Publishing…' : share ? 'Publish changes' : 'Create link'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
