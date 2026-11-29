import { useLayoutEffect, useState } from 'react'
import {
  measureBetween,
  measureToParent,
  readElementRect,
  readParentRect,
  type Guide,
  type Rect,
} from './inspect-geometry'

interface Props {
  bodyEl: HTMLElement | null
  /** Selected element id on this screen (measurement origin). */
  selectedId: string | null
  /** Element under the pointer while Option is held. */
  hoveredId: string | null
  active: boolean
}

interface InspectState {
  guides: Guide[]
  origin: Rect | null
  target: Rect | null
  sizeLabel: { x: number; y: number; text: string } | null
}

const EMPTY: InspectState = {
  guides: [],
  origin: null,
  target: null,
  sizeLabel: null,
}

function findEl(body: HTMLElement, id: string) {
  return body.querySelector<HTMLElement>(`[data-el-id="${CSS.escape(id)}"]`)
}

function buildState(
  body: HTMLElement,
  selectedId: string | null,
  hoveredId: string | null,
): InspectState {
  const parent = readParentRect(body)
  const selectedNode = selectedId ? findEl(body, selectedId) : null
  const hoveredNode = hoveredId ? findEl(body, hoveredId) : null

  const originRect = selectedNode ? readElementRect(selectedNode, body) : null
  const hoverRect = hoveredNode ? readElementRect(hoveredNode, body) : null

  // Option + hover another element while one is selected → gap between them.
  if (
    originRect &&
    hoverRect &&
    selectedId &&
    hoveredId &&
    selectedId !== hoveredId
  ) {
    return {
      guides: measureBetween(originRect, hoverRect),
      origin: originRect,
      target: hoverRect,
      sizeLabel: {
        x: hoverRect.x + hoverRect.w / 2,
        y: hoverRect.y - 6,
        text: `${Math.round(hoverRect.w)} × ${Math.round(hoverRect.h)}`,
      },
    }
  }

  // Option + hover (or selected with no other hover) → distance to frame.
  const subject = hoverRect ?? originRect
  if (!subject) return EMPTY

  return {
    guides: measureToParent(subject, parent),
    origin: originRect && hoverRect && selectedId !== hoveredId ? originRect : null,
    target: subject,
    sizeLabel: {
      x: subject.x + subject.w / 2,
      y: subject.y - 6,
      text: `${Math.round(subject.w)} × ${Math.round(subject.h)}`,
    },
  }
}

export function InspectOverlay({
  bodyEl,
  selectedId,
  hoveredId,
  active,
}: Props) {
  const [state, setState] = useState<InspectState>(EMPTY)

  useLayoutEffect(() => {
    if (!active || !bodyEl || (!selectedId && !hoveredId)) {
      setState(EMPTY)
      return
    }
    setState(buildState(bodyEl, selectedId, hoveredId))
  }, [active, bodyEl, selectedId, hoveredId])

  if (!active || (!state.origin && !state.target)) return null

  return (
    <div className="inspect-overlay" aria-hidden>
      {state.origin && (
        <div
          className="inspect-outline inspect-outline-origin"
          style={{
            left: state.origin.x,
            top: state.origin.y,
            width: state.origin.w,
            height: state.origin.h,
          }}
        />
      )}
      {state.target && (
        <div
          className="inspect-outline inspect-outline-target"
          style={{
            left: state.target.x,
            top: state.target.y,
            width: state.target.w,
            height: state.target.h,
          }}
        />
      )}

      {state.guides.map((g) => {
        const horizontal = g.axis === 'h'
        const length = horizontal ? g.x2 - g.x1 : g.y2 - g.y1
        const midX = (g.x1 + g.x2) / 2
        const midY = (g.y1 + g.y2) / 2
        return (
          <div key={g.id} className="inspect-guide">
            <div
              className={`inspect-line inspect-line-${g.axis}`}
              style={
                horizontal
                  ? { left: g.x1, top: g.y1, width: length }
                  : { left: g.x1, top: g.y1, height: length }
              }
            />
            <span
              className="inspect-label"
              style={{ left: midX, top: midY }}
            >
              {g.value}
            </span>
          </div>
        )
      })}

      {state.sizeLabel && (
        <span
          className="inspect-size"
          style={{ left: state.sizeLabel.x, top: state.sizeLabel.y }}
        >
          {state.sizeLabel.text}
        </span>
      )}
    </div>
  )
}
