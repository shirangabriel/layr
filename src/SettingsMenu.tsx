import { useEffect, useRef, useState } from 'react'
import type { ProjectReviewView } from './projects/types'
import type { ThemeMode } from './theme'

interface Props {
  themeMode: ThemeMode
  onThemeChange: (mode: ThemeMode) => void
  onOpenShortcuts: () => void
  /** The active project's review defaults: how the canvas opens for whoever reviews it. */
  review?: {
    project: Required<ProjectReviewView>
    /** What this browser shows now (it may have toggled its own). */
    current: Required<ProjectReviewView>
    onSave: (review: ProjectReviewView) => void
  }
}

const REVIEW_OPTIONS: { key: keyof ProjectReviewView; label: string }[] = [
  { key: 'showStates', label: 'States side by side' },
  { key: 'fullLength', label: 'Full length' },
]

const THEME_OPTIONS: { id: ThemeMode; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
]

function themeLabel(mode: ThemeMode) {
  return THEME_OPTIONS.find((o) => o.id === mode)?.label ?? 'System'
}

export function SettingsMenu({ themeMode, onThemeChange, onOpenShortcuts, review }: Props) {
  const [open, setOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) {
      setThemeOpen(false)
      return
    }

    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (themeOpen) setThemeOpen(false)
        else setOpen(false)
      }
    }

    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, themeOpen])

  return (
    <div className="settings" ref={rootRef}>
      <button
        type="button"
        className={`settings-trigger ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title="Settings"
        aria-label="Settings"
        aria-expanded={open}
        aria-haspopup="menu"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
          <path
            fill="currentColor"
            d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.07 7.07 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 14.9 2h-3.8a.5.5 0 0 0-.49.42l-.36 2.54c-.59.24-1.13.55-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L3.71 8.48a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L3.83 14.58a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.43.34.68.22l2.39-.96c.5.39 1.04.7 1.63.94l.36 2.54c.05.24.25.42.49.42h3.8c.24 0 .44-.18.49-.42l.36-2.54c.59-.24 1.13-.55 1.63-.94l2.39.96c.25.1.54 0 .68-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z"
          />
        </svg>
      </button>

      {open && (
        <div className="settings-menu" role="menu" aria-label="Settings">
          <button
            type="button"
            role="menuitem"
            className={`settings-menu-item settings-menu-item-row ${themeOpen ? 'is-open' : ''}`}
            aria-expanded={themeOpen}
            onClick={() => setThemeOpen((v) => !v)}
          >
            <span>Theme</span>
            <span className="settings-menu-meta">
              {themeLabel(themeMode)}
              <span className="settings-chevron" aria-hidden>
                {themeOpen ? '▾' : '›'}
              </span>
            </span>
          </button>

          {themeOpen && (
            <div className="settings-submenu" role="group" aria-label="Theme">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={themeMode === opt.id}
                  className={`settings-menu-item ${themeMode === opt.id ? 'is-active' : ''}`}
                  onClick={() => {
                    onThemeChange(opt.id)
                    setOpen(false)
                  }}
                >
                  <span>{opt.label}</span>
                  {themeMode === opt.id && (
                    <span className="settings-check">✓</span>
                  )}
                </button>
              ))}
            </div>
          )}

          {review && (
            <div role="group" aria-label="Project review view">
              <div className="settings-divider" role="separator" />
              <div className="settings-menu-heading" title="How the canvas opens for anyone reviewing this project. Each person can still toggle their own view.">
                Project opens with
              </div>
              {REVIEW_OPTIONS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={review.project[key]}
                  className="settings-menu-item"
                  onClick={() => review.onSave({ [key]: !review.project[key] })}
                >
                  <span>{label}</span>
                  {review.project[key] && <span className="settings-check">✓</span>}
                </button>
              ))}
              {(review.current.showStates !== review.project.showStates ||
                review.current.fullLength !== review.project.fullLength) && (
                <button
                  type="button"
                  role="menuitem"
                  className="settings-menu-item"
                  title="Make what this browser shows now the project's default"
                  onClick={() => review.onSave(review.current)}
                >
                  <span>Use my current view</span>
                </button>
              )}
            </div>
          )}

          <div className="settings-divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="settings-menu-item"
            onClick={() => {
              onOpenShortcuts()
              setOpen(false)
            }}
          >
            <span>Keyboard shortcuts</span>
            <kbd className="settings-menu-meta">?</kbd>
          </button>
        </div>
      )}
    </div>
  )
}
