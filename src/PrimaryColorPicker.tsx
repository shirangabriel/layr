import { useEffect, useId, useRef, useState } from 'react'
import { normalizeHex } from './design-system/color'
import type { PrimarySwatch } from './design-system/types'

interface Props {
  primaryColor: string
  swatches: PrimarySwatch[]
  /** True when using the design-system default (no override). */
  isDefault?: boolean
  onChange: (hex: string | null) => void
}

export function PrimaryColorPicker({
  primaryColor,
  swatches,
  isDefault = false,
  onChange,
}: Props) {
  const labelId = useId()
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const active = normalizeHex(primaryColor)
  const defaultSwatch = swatches[0]
  const activeSwatch = swatches.find((s) => normalizeHex(s.value) === active)
  const label = isDefault
    ? `Default${defaultSwatch ? ` (${defaultSwatch.label})` : ''}`
    : (activeSwatch?.label ?? 'Custom')

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div className="ds-field primary-picker" ref={rootRef} aria-labelledby={labelId}>
      <span className="ds-field-label" id={labelId}>
        Primary
      </span>
      <button
        type="button"
        className={`ds-select primary-picker-trigger ${open ? 'is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          className="primary-picker-chip"
          style={{ background: primaryColor }}
          aria-hidden
        />
        <span className="primary-picker-value">{label}</span>
      </button>

      {open && (
        <div
          id={listId}
          className="primary-picker-popover"
          role="listbox"
          aria-label="Primary color"
        >
          <button
            type="button"
            role="option"
            aria-selected={isDefault}
            className={`primary-reset ${isDefault ? 'is-selected' : ''}`}
            disabled={isDefault}
            onClick={() => {
              onChange(null)
              setOpen(false)
            }}
          >
            {defaultSwatch && (
              <span
                className="primary-picker-chip"
                style={{ background: defaultSwatch.value }}
                aria-hidden
              />
            )}
            <span>Reset to default</span>
          </button>
          <div className="primary-swatches">
            {swatches.map((swatch) => {
              const value = normalizeHex(swatch.value)
              const selected = !isDefault && value === active
              return (
                <button
                  key={swatch.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`primary-swatch ${selected ? 'is-selected' : ''}`}
                  style={{ background: swatch.value }}
                  title={swatch.label}
                  aria-label={swatch.label}
                  onClick={() => {
                    onChange(swatch.value)
                    setOpen(false)
                  }}
                />
              )
            })}
            <label
              className={`primary-swatch primary-swatch-custom ${!isDefault && !activeSwatch ? 'is-selected' : ''}`}
              title="Custom color"
            >
              <span className="primary-swatch-custom-icon" aria-hidden>
                +
              </span>
              <input
                type="color"
                className="primary-swatch-input"
                value={active}
                aria-label="Custom primary color"
                onChange={(e) => {
                  onChange(e.target.value)
                }}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
