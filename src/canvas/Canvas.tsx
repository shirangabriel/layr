import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type WheelEvent,
} from 'react'
import { MobileScreen } from './MobileScreen'
import type { Scene, Selection } from '../scene/types'

interface Props {
  scene: Scene
  selection: Selection
  onSelect: (selection: Selection) => void
  scale: number
  onScaleChange: (scale: number) => void
}

const MIN_SCALE = 0.25
const MAX_SCALE = 3

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    target.isContentEditable
  )
}

export function Canvas({ scene, selection, onSelect, scale, onScaleChange }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [pan, setPan] = useState({ x: 80, y: 60 })
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [isPanning, setIsPanning] = useState(false)
  const spaceHeldRef = useRef(false)
  const drag = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
  } | null>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return
      if (isTypingTarget(e.target)) return
      if (e.repeat) return
      e.preventDefault()
      spaceHeldRef.current = true
      setSpaceHeld(true)
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return
      spaceHeldRef.current = false
      setSpaceHeld(false)
    }

    const onBlur = () => {
      spaceHeldRef.current = false
      setSpaceHeld(false)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const onWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault()
      const rect = viewportRef.current?.getBoundingClientRect()
      if (!rect) return

      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      const delta = -e.deltaY * 0.0015
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * (1 + delta)))
      const ratio = next / scale

      setPan((p) => ({
        x: mx - (mx - p.x) * ratio,
        y: my - (my - p.y) * ratio,
      }))
      onScaleChange(next)
    },
    [scale, onScaleChange],
  )

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return

    const onScreen = !!(e.target as HTMLElement).closest('.mobile-screen')

    // Empty canvas click clears selection; pan only with Space held
    if (!spaceHeldRef.current) {
      if (!onScreen) onSelect(null)
      return
    }

    drag.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    }
    setIsPanning(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current || drag.current.pointerId !== e.pointerId) return
    setPan({
      x: drag.current.originX + (e.clientX - drag.current.startX),
      y: drag.current.originY + (e.clientY - drag.current.startY),
    })
  }

  const onPointerUp = (e: PointerEvent) => {
    if (drag.current?.pointerId === e.pointerId) {
      drag.current = null
      setIsPanning(false)
    }
  }

  const modeClass = isPanning
    ? 'is-panning'
    : spaceHeld
      ? 'is-pan-ready'
      : ''

  return (
    <div
      ref={viewportRef}
      className={`canvas-viewport ${modeClass}`}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        className="canvas-world"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
        }}
      >
        <div className="canvas-grid" aria-hidden />
        {scene.screens.map((screen) => (
          <MobileScreen
            key={screen.id}
            screen={screen}
            selection={selection}
            onSelectScreen={(screenId) => onSelect({ kind: 'screen', screenId })}
            onSelectElement={(screenId, elementId) =>
              onSelect({ kind: 'element', screenId, elementId })
            }
          />
        ))}
      </div>

      {scene.screens.length === 0 && (
        <div className="canvas-empty">
          <p>Empty canvas</p>
          <p className="canvas-empty-hint">
            Tell the agent: “Add a mobile screen”
          </p>
        </div>
      )}
    </div>
  )
}
