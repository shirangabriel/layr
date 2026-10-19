import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

export interface UndoToastState {
  id: string
  message: string
  durationMs: number
  onUndo: () => void | Promise<void>
  onDismiss: () => void
}

interface Props {
  toast: UndoToastState | null
}

export function UndoToast({ toast }: Props) {
  const [progress, setProgress] = useState(1)

  useEffect(() => {
    if (!toast) return

    setProgress(1)
    const started = performance.now()
    let frame = 0
    let cancelled = false

    const tick = (now: number) => {
      if (cancelled) return
      const elapsed = now - started
      const remaining = Math.max(0, 1 - elapsed / toast.durationMs)
      setProgress(remaining)
      if (remaining <= 0) {
        toast.onDismiss()
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [toast])

  if (!toast) return null

  return createPortal(
    <div className="undo-toast" role="status">
      <div className="undo-toast-body">
        <span className="undo-toast-message">{toast.message}</span>
        <button
          type="button"
          className="undo-toast-undo"
          onClick={() => {
            void toast.onUndo()
          }}
        >
          Undo
        </button>
      </div>
      <div className="undo-toast-track" aria-hidden>
        <div
          className="undo-toast-progress"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
    </div>,
    document.body,
  )
}
