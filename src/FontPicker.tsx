import { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ensureGoogleFontLoaded,
  findGoogleFont,
  GOOGLE_FONTS,
  type MockupFontId,
} from './design-system/fonts'

interface FontOption {
  id: MockupFontId
  label: string
  previewFamily?: string
}

interface Props {
  fontId: MockupFontId
  previewFontId: MockupFontId | null
  onCommit: (id: MockupFontId) => void
  onPreview: (id: MockupFontId | null) => void
  packDefaultFontLabel: string
}

export function FontPicker({
  fontId,
  previewFontId,
  onCommit,
  onPreview,
  packDefaultFontLabel,
}: Props) {
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  const options = useMemo<FontOption[]>(
    () => [
      { id: 'pack', label: `Default (${packDefaultFontLabel})` },
      ...GOOGLE_FONTS.map((f) => ({
        id: f.id,
        label: f.family,
        previewFamily: f.family,
      })),
    ],
    [packDefaultFontLabel],
  )

  const activeId = previewFontId ?? fontId
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.id === activeId),
  )
  const displayLabel =
    options.find((o) => o.id === (open ? activeId : fontId))?.label ??
    packDefaultFontLabel

  useEffect(() => {
    if (!open) return
    // Prefetch fonts so arrow-key browsing looks right immediately
    for (const font of GOOGLE_FONTS) ensureGoogleFontLoaded(font)
  }, [open])

  useEffect(() => {
    if (!open) return
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-font-id="${CSS.escape(String(activeId))}"]`,
    )
    el?.scrollIntoView({ block: 'nearest' })
  }, [open, activeId])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        onPreview(null)
        setOpen(false)
      }
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [open, onPreview])

  const move = (delta: number) => {
    const nextIndex = (activeIndex + delta + options.length) % options.length
    const next = options[nextIndex]!
    if (next.previewFamily) {
      const opt = findGoogleFont(next.id)
      if (opt) ensureGoogleFontLoaded(opt)
    }
    onPreview(next.id)
  }

  const commit = (id: MockupFontId) => {
    onCommit(id)
    setOpen(false)
  }

  const openAndPreview = () => {
    setOpen(true)
    onPreview(fontId)
  }

  return (
    <div className="ds-field font-picker" ref={rootRef}>
      <span className="ds-field-label" id={`${listId}-label`}>
        Font
      </span>
      <button
        type="button"
        className={`ds-select font-picker-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={`${listId}-label`}
        onClick={() => {
          if (open) {
            onPreview(null)
            setOpen(false)
          } else {
            openAndPreview()
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open) openAndPreview()
            else move(e.key === 'ArrowDown' ? 1 : -1)
            return
          }
          if (!open) return
          if (e.key === 'Enter') {
            e.preventDefault()
            commit(activeId)
            return
          }
          if (e.key === 'Escape') {
            e.preventDefault()
            onPreview(null)
            setOpen(false)
          }
        }}
      >
        <span
          className="font-picker-value"
          style={{
            fontFamily:
              activeId === 'pack'
                ? undefined
                : findGoogleFont(activeId)
                  ? `'${findGoogleFont(activeId)!.family}', system-ui, sans-serif`
                  : undefined,
          }}
        >
          {displayLabel}
        </span>
      </button>

      {open && (
        <div
          ref={listRef}
          id={listId}
          className="font-picker-list"
          role="listbox"
          aria-label="Fonts"
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              move(1)
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              move(-1)
            } else if (e.key === 'Enter') {
              e.preventDefault()
              commit(activeId)
            } else if (e.key === 'Escape') {
              e.preventDefault()
              onPreview(null)
              setOpen(false)
            }
          }}
        >
          {options.map((opt) => {
            const selected = opt.id === fontId
            const active = opt.id === activeId
            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                data-font-id={opt.id}
                aria-selected={selected}
                className={`font-picker-option ${active ? 'is-active' : ''} ${selected ? 'is-selected' : ''}`}
                style={{
                  fontFamily: opt.previewFamily
                    ? `'${opt.previewFamily}', system-ui, sans-serif`
                    : undefined,
                }}
                onMouseEnter={() => {
                  if (opt.previewFamily) {
                    const g = findGoogleFont(opt.id)
                    if (g) ensureGoogleFontLoaded(g)
                  }
                  onPreview(opt.id)
                }}
                onClick={() => commit(opt.id)}
              >
                <span>{opt.label}</span>
                {selected && <span className="font-picker-check">✓</span>}
              </button>
            )
          })}
          <p className="font-picker-hint">↑↓ preview · Enter select · Esc cancel</p>
        </div>
      )}
    </div>
  )
}
