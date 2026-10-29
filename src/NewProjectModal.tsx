import { useEffect, useRef, useState } from 'react'
import {
  TARGET_PLATFORMS,
  type TargetPlatform,
} from './projects/types'

const LABELS: Record<TargetPlatform, string> = {
  mobile: 'Mobile',
  web: 'Web',
  desktop: 'Desktop',
}

interface Props {
  open: boolean
  onClose: () => void
  onCreate: (input: {
    name: string
    platforms: TargetPlatform[]
  }) => Promise<void>
}

export function NewProjectModal({ open, onClose, onCreate }: Props) {
  const [name, setName] = useState('Untitled')
  const [platforms, setPlatforms] = useState<TargetPlatform[]>(['mobile'])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    setName('Untitled')
    setPlatforms(['mobile'])
    setBusy(false)
    setError(null)
    const id = window.setTimeout(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    }, 0)
    return () => window.clearTimeout(id)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onPointer = (e: PointerEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [open, onClose])
// o;methingkd
  if (!open) return null

  const toggle = (p: TargetPlatform) => {
    setPlatforms((prev) => {
      if (prev.includes(p)) {
        if (prev.length === 1) return prev
        return prev.filter((x) => x !== p)
      }
      return TARGET_PLATFORMS.filter((x) => x === p || prev.includes(x))
    })
  }

  const submit = async () => {
    if (platforms.length === 0 || busy) return
    setBusy(true)
    setError(null)
    try {
      await onCreate({
        name: name.trim() || 'Untitled',
        platforms,
      })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create project')
      setBusy(false)
    }
  }

  return (
    <div className="new-project-overlay" role="presentation">
      <div
        ref={panelRef}
        className="new-project-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-project-title"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <h2 id="new-project-title" className="new-project-title">
          New project
        </h2>

        <div className="new-project-field">
          <span className="new-project-label">Platforms</span>
          <div
            className="new-project-platforms"
            role="group"
            aria-label="Platforms"
          >
            {TARGET_PLATFORMS.map((p) => {
              const on = platforms.includes(p)
              return (
                <button
                  key={p}
                  type="button"
                  className={`new-project-chip ${on ? 'is-on' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggle(p)}
                >
                  {LABELS[p]}
                </button>
              )
            })}
          </div>
        </div>

        <label className="new-project-field">
          <span className="new-project-label">Name</span>
          <input
            ref={inputRef}
            className="new-project-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit()
            }}
            maxLength={64}
          />
        </label>

        {error && <p className="new-project-error">{error}</p>}

        <div className="new-project-actions">
          <button
            type="button"
            className="new-project-btn new-project-btn-ghost"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="new-project-btn new-project-btn-primary"
            onClick={() => void submit()}
            disabled={busy || platforms.length === 0}
          >
            {busy ? 'Creating…' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  )
}
