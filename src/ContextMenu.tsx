import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

export interface ContextMenuItem {
  id: string
  label: string
  danger?: boolean
  disabled?: boolean
  /** Keyboard hint shown on the right (e.g. "⌘D"). */
  shortcut?: string
}

interface Props {
  x: number
  y: number
  items: ContextMenuItem[]
  onAction: (id: string) => void
  onClose: () => void
}

export function ContextMenu({ x, y, items, onAction, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const t = window.setTimeout(() => {
      window.addEventListener('pointerdown', onPointerDown, true)
    }, 0)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const pad = 8
  const approxW = 180
  const approxH = items.length * 36 + 12
  const left = Math.min(x, window.innerWidth - approxW - pad)
  const top = Math.min(y, window.innerHeight - approxH - pad)

  return createPortal(
    <div
      ref={ref}
      className="context-menu"
      style={{ left, top }}
      role="menu"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          className={`context-menu-item ${item.danger ? 'is-danger' : ''}`}
          disabled={item.disabled}
          onPointerDown={(e) => {
            // Fire on pointerdown so action runs before any canvas handlers
            if (item.disabled || e.button !== 0) return
            e.preventDefault()
            e.stopPropagation()
            onAction(item.id)
            onClose()
          }}
        >
          <span className="context-menu-label">{item.label}</span>
          {item.shortcut && <span className="context-menu-shortcut">{item.shortcut}</span>}
        </button>
      ))}
    </div>,
    document.body,
  )
}
