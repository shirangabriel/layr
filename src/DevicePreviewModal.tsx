/**
 * Preview on device: a QR code for the selected screen. The phone opens it over the local
 * network (`layr start --lan`) and shows the screen full screen, live (src/preview).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { renderSVG } from 'uqr'

interface Link {
  lan: boolean
  port: number
  path: string
  urls: string[]
  hint: string
}

interface Props {
  screenId: string | null
  screenName?: string
  onClose: () => void
}

export function DevicePreviewModal({ screenId, screenName, onClose }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [link, setLink] = useState<Link | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pick, setPick] = useState(0)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let live = true
    const q = screenId ? `?screenId=${encodeURIComponent(screenId)}` : ''
    fetch(`/api/v1/preview/link${q}`)
      .then((r) => (r.ok ? (r.json() as Promise<Link>) : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((l) => live && setLink(l))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [screenId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const url = link?.urls[pick] ?? link?.urls[0]
  const svg = useMemo(() => (url ? renderSVG(url, { border: 2 }) : null), [url])

  return (
    <div
      className="new-project-overlay"
      role="presentation"
      onPointerDown={(e) => {
        if (!panelRef.current?.contains(e.target as Node)) onClose()
      }}
    >
      <div ref={panelRef} className="new-project-modal device-preview-modal" role="dialog" aria-modal="true" aria-labelledby="device-preview-title">
        <h2 id="device-preview-title" className="new-project-title">
          Preview on device
        </h2>
        <p className="device-preview-sub">
          {screenName ? <strong>{screenName}</strong> : 'The first screen'} at your phone's real size. Tap actions work,
          edits appear live, rotate for landscape. Long-press for other screens and states.
        </p>

        {error && <p className="new-project-error">Couldn't get the preview link: {error}</p>}
        {link && !link.lan && (
          <div className="device-preview-off">
            <p>{link.hint}</p>
            <code>layr start --lan</code>
            <p className="device-preview-muted">
              Other devices only get a read-only preview, and need the code from this dialog. Or try it on this computer:{' '}
              <a href={link.path} target="_blank" rel="noreferrer">
                open the preview
              </a>
              .
            </p>
          </div>
        )}
        {link?.lan && !url && <p className="new-project-error">{link.hint}</p>}
        {url && svg && (
          <>
            <div className="device-preview-qr" aria-label="QR code" role="img" dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="device-preview-muted">Scan with the phone's camera. Same Wi-Fi as this computer.</p>
            <div className="device-preview-url">
              {link!.urls.length > 1 ? (
                <select value={pick} onChange={(e) => setPick(Number(e.target.value))} aria-label="Network address">
                  {link!.urls.map((u, i) => (
                    <option key={u} value={i}>
                      {new URL(u).host}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{new URL(url).host}</span>
              )}
              <button
                type="button"
                className="new-project-btn new-project-btn-ghost"
                onClick={() => {
                  void navigator.clipboard.writeText(url).then(() => {
                    setCopied(true)
                    window.setTimeout(() => setCopied(false), 1500)
                  })
                }}
              >
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            <p className="device-preview-muted">
              On iPhone, Share → Add to Home Screen hides Safari's bars, so you see the screen as an app.
            </p>
          </>
        )}
        <div className="new-project-actions">
          <button type="button" className="new-project-btn new-project-btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
