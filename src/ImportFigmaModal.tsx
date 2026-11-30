/**
 * Import from Figma: drop (or paste) a .json exported with the Export to Layr
 * Figma plugin. No token needed: the plugin runs with the user's own Figma
 * session. Frames become screens, as with `layr import figma`.
 */
import { useEffect, useRef, useState } from 'react'
import { GOOGLE_FONTS } from './design-system/font-list'

interface Loaded {
  name: string
  size: number
  data: unknown
  /** Top-level frames found (rough count, for the summary). */
  frames: number
  fileName: string
}

interface ImportResult {
  projectId: string
  into: 'new' | 'active'
  pages: string[]
  screens: { id: string; name: string }[]
  stats: { screens: number; components: number; links: number; inferredLayouts: number; imagePlaceholders: number }
  theme: Record<string, string>
  fidelity: string
  issues: unknown[]
  lint: { errors: number; warnings: number }
}

interface Props {
  open: boolean
  /** A file dropped onto the window opens the dialog with it loaded. */
  initialFile: File | null
  hasProject: boolean
  onClose: () => void
}

type FigmaLike = {
  name?: string
  document?: { children?: { type?: string; children?: { type?: string; absoluteBoundingBox?: { width: number; height: number } }[] }[] }
  nodes?: Record<string, unknown>
}

function parseFigmaExport(text: string, fileName: string): Loaded {
  let data: FigmaLike
  try {
    data = JSON.parse(text) as FigmaLike
  } catch {
    throw new Error(`${fileName} isn't JSON. Export it with the Export to Layr plugin in Figma.`)
  }
  if (!data || typeof data !== 'object' || (!data.document && !data.nodes)) {
    throw new Error(`${fileName} isn't a Figma export. Export it with the Export to Layr plugin in Figma.`)
  }
  const pages = data.document?.children ?? []
  const frames = data.document
    ? pages.reduce(
        (n, p) =>
          n +
          (p.children ?? []).filter((c) => (c.absoluteBoundingBox?.width ?? 0) >= 240 && (c.absoluteBoundingBox?.height ?? 0) >= 240).length,
        0,
      )
    : Object.keys(data.nodes ?? {}).length
  return { name: data.name ?? 'Figma import', size: text.length, data, frames, fileName }
}

export function ImportFigmaModal({ open, initialFile, hasProject, onClose }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [into, setInto] = useState<'new' | 'active'>('new')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [dragging, setDragging] = useState(false)
  const [manifest, setManifest] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  /** The project that was open before importing, to go back to on undo. */
  const [previousProject, setPreviousProject] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const load = async (file: File) => {
    setError(null)
    setResult(null)
    try {
      const next = parseFigmaExport(await file.text(), file.name)
      setLoaded(next)
      setName(next.name)
    } catch (e) {
      setLoaded(null)
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  useEffect(() => {
    if (!open) return
    setLoaded(null)
    setInto('new')
    setName('')
    setBusy(false)
    setError(null)
    setResult(null)
    setCopied(false)
    if (initialFile) void load(initialFile)
    void fetch('/api/import/figma/plugin')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { manifest?: string } | null) => setManifest(d?.manifest ?? null))
      .catch(() => {})
  }, [open, initialFile])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    // Pasting the plugin's "Copy" output works too.
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.tagName === 'INPUT') return
      const text = e.clipboardData?.getData('text/plain')
      if (!text) return
      e.preventDefault()
      setError(null)
      setResult(null)
      try {
        const next = parseFigmaExport(text, 'Pasted text')
        setLoaded({ ...next, fileName: 'Pasted from Figma' })
        setName(next.name)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('paste', onPaste)
    }
  }, [open, busy, onClose])

  if (!open) return null

  const submit = async () => {
    if (!loaded || busy) return
    setBusy(true)
    setError(null)
    try {
      const before = (await fetch('/api/projects').then((r) => r.json())) as { activeId?: string }
      setPreviousProject(before.activeId ?? null)
      const res = await fetch('/api/import/figma', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: loaded.data, into, ...(into === 'new' && name.trim() ? { name: name.trim() } : {}) }),
      })
      const text = await res.text()
      if (!res.ok) throw new Error(text || 'Import failed')
      setResult(JSON.parse(text) as ImportResult)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed')
    } finally {
      setBusy(false)
    }
  }

  /** Take the import back out: delete the new project, or remove the pages it added. */
  const undo = async () => {
    if (!result || busy) return
    setBusy(true)
    setError(null)
    try {
      const post = (url: string, body: unknown) =>
        fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => {
          if (!r.ok) throw new Error((await r.text()) || 'Undo failed')
        })
      if (result.into === 'new') {
        await post('/api/projects/delete', { projectId: result.projectId })
        if (previousProject && previousProject !== result.projectId) await post('/api/projects/active', { projectId: previousProject })
      } else {
        await post('/api/scene/mutate', result.pages.map((pageId) => ({ op: 'removePage', pageId })))
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Undo failed')
      setBusy(false)
    }
  }

  const copyManifest = async () => {
    if (!manifest) return
    try {
      await navigator.clipboard.writeText(manifest)
      setCopied(true)
    } catch {
      /* clipboard blocked: the path is selectable anyway */
    }
  }

  return (
    <div
      className="new-project-overlay"
      role="presentation"
      onPointerDown={(e) => {
        if (!busy && !panelRef.current?.contains(e.target as Node)) onClose()
      }}
    >
      <div
        ref={panelRef}
        className="new-project-modal import-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setDragging(false)
          const file = e.dataTransfer.files[0]
          if (file) void load(file)
        }}
      >
        <h2 id="import-title" className="new-project-title">
          Import from Figma
        </h2>

        {result ? (
          <>
            <div className="import-result">
              <strong>
                {result.stats.screens} {result.stats.screens === 1 ? 'screen' : 'screens'} imported
              </strong>
              <ul>
                <li>
                  {result.stats.components} components matched · {result.stats.links} prototype links
                </li>
                {Object.keys(result.theme).length > 0 && (
                  <li>
                    Theme:{' '}
                    {Object.entries(result.theme)
                      .map(([k, v]) =>
                        k === 'designSystem'
                          ? v === 'apple' ? 'Apple HIG' : 'Material'
                          : k === 'font'
                            ? `font ${GOOGLE_FONTS.find((f) => f.id === v)?.family ?? v}`
                            : `color ${v}`,
                      )
                      .join(', ')}
                  </li>
                )}
                <li>Starts in {result.fidelity === 'wireframe' ? 'wireframe' : 'hi-fi'}</li>
                {(result.issues.length > 0 || result.lint.errors + result.lint.warnings > 0) && (
                  <li className="import-muted">
                    {result.issues.length} notes, {result.lint.errors} lint errors, {result.lint.warnings} warnings. Ask your
                    agent to “tidy the Figma import”.
                  </li>
                )}
              </ul>
            </div>
            {error && <p className="new-project-error">{error}</p>}
            <div className="new-project-actions">
              <button
                type="button"
                className="new-project-btn new-project-btn-ghost"
                onClick={() => void undo()}
                disabled={busy}
                title={result.into === 'new' ? 'Delete the imported project' : 'Remove the pages this import added'}
              >
                {busy ? 'Undoing…' : 'Undo import'}
              </button>
              <button type="button" className="new-project-btn new-project-btn-primary" onClick={onClose} disabled={busy}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`import-drop ${dragging ? 'is-dragging' : ''} ${loaded ? 'is-loaded' : ''}`}
              onClick={() => inputRef.current?.click()}
            >
              {loaded ? (
                <>
                  <strong>{loaded.name}</strong>
                  <span>
                    {loaded.fileName}
                    {loaded.frames > 0 && ` · ${loaded.frames} ${loaded.frames === 1 ? 'frame' : 'frames'}`} ·{' '}
                    {Math.max(1, Math.round(loaded.size / 1024))} KB
                  </span>
                </>
              ) : (
                <>
                  <strong>Drop the exported .json here</strong>
                  <span>or click to choose a file, or paste</span>
                </>
              )}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void load(file)
                e.target.value = ''
              }}
            />

            {loaded && (
              <>
                <div className="new-project-field">
                  <span className="new-project-label">Import into</span>
                  <div className="new-project-platforms" role="group" aria-label="Import into">
                    <button type="button" className={`new-project-chip ${into === 'new' ? 'is-on' : ''}`} aria-pressed={into === 'new'} onClick={() => setInto('new')}>
                      New project
                    </button>
                    <button
                      type="button"
                      className={`new-project-chip ${into === 'active' ? 'is-on' : ''}`}
                      aria-pressed={into === 'active'}
                      disabled={!hasProject}
                      onClick={() => setInto('active')}
                    >
                      This project
                    </button>
                  </div>
                </div>
                {into === 'new' && (
                  <label className="new-project-field">
                    <span className="new-project-label">Name</span>
                    <input
                      className="new-project-input"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void submit()
                      }}
                      maxLength={64}
                    />
                  </label>
                )}
              </>
            )}

            {!loaded && (
              <details className="import-help">
                <summary>How do I export from Figma?</summary>
                <ol>
                  <li>
                    In the Figma desktop app: <b>Plugins → Development → Import plugin from manifest…</b> and pick:
                    {manifest && (
                      <span className="import-path">
                        <code>{manifest}</code>
                        <button type="button" onClick={() => void copyManifest()}>
                          {copied ? 'Copied' : 'Copy'}
                        </button>
                      </span>
                    )}
                  </li>
                  <li>
                    Select frames, run <b>Plugins → Development → Export to Layr</b>, and click <b>Export</b>, then <b>Download</b>.
                  </li>
                  <li>Drop the file here. The first step is needed only once.</li>
                </ol>
              </details>
            )}

            {error && <p className="new-project-error">{error}</p>}

            <div className="new-project-actions">
              <button type="button" className="new-project-btn new-project-btn-ghost" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button type="button" className="new-project-btn new-project-btn-primary" onClick={() => void submit()} disabled={!loaded || busy}>
                {busy ? 'Importing…' : 'Import'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
