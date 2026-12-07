import { useLayoutEffect, useRef, useState } from 'react'
import type { Comment, FeedbackShape } from '../agent-protocol/types'
import type { Scene } from '../scene/types'
import { feedbackCropUrl, nodeBounds, type useFeedback } from './useFeedback'
import './feedback.css'

type Point = { x: number; y: number }
type Feedback = ReturnType<typeof useFeedback>

export function FeedbackPanel({ feedback, scene, onClose, onFocus, focused, showResolved, onShowResolvedChange }: {
  feedback: Feedback
  scene: Scene
  onClose: () => void
  onFocus: (comment: Comment) => void
  focused?: string
  showResolved: boolean
  onShowResolvedChange: (show: boolean) => void
}) {
  const grouped = new Map<string, Comment[]>()
  for (const item of feedback.items) {
    if (!showResolved && item.status === 'resolved') continue
    const id = item.target.screenId
    const group = grouped.get(id)
    if (group) group.push(item)
    else grouped.set(id, [item])
  }
  const hasOpen = feedback.items.some((item) => item.status === 'open')
  const hasResolved = feedback.items.some((item) => item.status === 'resolved')
  return (
    <aside className="feedback-panel" aria-label="Canvas feedback" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <header className="feedback-head">
        <strong>Feedback</strong>
        <button type="button" onClick={onClose} disabled={feedback.busy} aria-label="Close feedback">×</button>
      </header>
      <div className="feedback-tools">
        <button type="button" aria-pressed={feedback.marking} onClick={feedback.toggleMarking} disabled={!!feedback.draft}>Mark frame</button>
        <button type="button" className="feedback-primary" onClick={feedback.send} disabled={!hasOpen || feedback.busy || !!feedback.draft}>Send to agent</button>
      </div>
      {feedback.marking && !feedback.draft && <p className="feedback-help">Click an element or drag to mark an area.</p>}
      {feedback.draft && <FeedbackComposer busy={feedback.busy} onSave={feedback.save} onCancel={feedback.cancelDraft} />}
      {feedback.notice && <p role="status" className="feedback-status">{feedback.notice}</p>}
      {feedback.error && <p role="alert" className="feedback-error">{feedback.error}</p>}
      {hasResolved && (
        <label className="feedback-show-resolved">
          <input type="checkbox" checked={showResolved} onChange={(event) => onShowResolvedChange(event.target.checked)} />
          Show resolved
        </label>
      )}
      {grouped.size === 0 && !feedback.draft && <p className="feedback-empty">{hasResolved ? 'No open feedback.' : 'No feedback yet.'}</p>}
      {[...grouped].map(([screenId, items]) => (
        <section className="feedback-group" key={screenId}>
          <h3>{scene.screens.find((screen) => screen.id === screenId)?.name ?? screenId}</h3>
          {items.map((item) => (
            <article className={focused === item.id ? 'is-focused' : undefined} key={item.id}>
              <button className="feedback-jump" type="button" onClick={() => onFocus(item)}>
                <span className={`feedback-number ${item.status === 'resolved' ? 'is-resolved' : ''}`}>{feedback.items.indexOf(item) + 1}</span>
                <span><small>{item.feedback?.state} · {item.status}</small><span>{item.body}</span></span>
              </button>
              {item.reply && <p className="feedback-reply"><strong>Agent</strong> {item.reply}</p>}
              <div className="feedback-item-actions">
                <a href={feedbackCropUrl(item.id)} target="_blank" rel="noreferrer">View crop</a>
                {item.status === 'resolved' && <button type="button" disabled={feedback.busy} onClick={() => feedback.reopen(item.id)}>Reopen</button>}
              </div>
            </article>
          ))}
        </section>
      ))}
    </aside>
  )
}

function FeedbackComposer({ busy, onSave, onCancel }: {
  busy: boolean
  onSave: (body: string) => void
  onCancel: () => void
}) {
  const [body, setBody] = useState('')
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(body) }}>
      <label htmlFor="feedback-body">What should change?</label>
      <textarea id="feedback-body" autoFocus value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} rows={3} />
      <div className="feedback-tools">
        <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button type="submit" className="feedback-primary" disabled={!body.trim() || busy}>{busy ? 'Saving…' : 'Save pin'}</button>
      </div>
    </form>
  )
}

type FrameMark = { comment: Comment; number: number }
const NO_MARKS: FrameMark[] = []

function anchor(comment: Comment, frame: HTMLElement): Point {
  const { shape } = comment.feedback!
  if (comment.target.kind !== 'element') return shape
  const node = frame.querySelector<HTMLElement>(`[data-el-id="${CSS.escape(comment.target.elementId)}"]`)
  if (!node || !node.getClientRects().length) return shape
  const bounds = nodeBounds(frame, node)
  return { x: bounds.right, y: bounds.top }
}

export function FeedbackMarks({ items = NO_MARKS, activeShape, onFocus }: {
  items?: FrameMark[]
  activeShape?: FeedbackShape
  onFocus: (comment: Comment) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [positions, setPositions] = useState<Record<string, Point>>({})
  useLayoutEffect(() => {
    const layer = ref.current
    const frame = layer?.parentElement
    if (!layer || !frame || !items.length) return
    const update = () => {
      if (!frame.getBoundingClientRect().width) return
      const next = Object.fromEntries(items.map(({ comment }) => [comment.id, anchor(comment, frame)]))
      setPositions((prior) => items.every(({ comment }) => prior[comment.id]?.x === next[comment.id]?.x && prior[comment.id]?.y === next[comment.id]?.y) ? prior : next)
    }
    update()
    const resize = new ResizeObserver(update)
    resize.observe(frame)
    const observeNodes = () => {
      for (const { comment } of items) {
        if (comment.target.kind !== 'element') continue
        const el = frame.querySelector(`[data-el-id="${CSS.escape(comment.target.elementId)}"]`)
        if (el) resize.observe(el)
      }
    }
    observeNodes()
    const observer = new MutationObserver((changes) => {
      if (changes.every(({ target }) => layer.contains(target))) return
      observeNodes()
      update()
    })
    observer.observe(frame, { subtree: true, childList: true, attributes: true, characterData: true })
    frame.addEventListener('scroll', update, true)
    return () => {
      resize.disconnect()
      observer.disconnect()
      frame.removeEventListener('scroll', update, true)
    }
  }, [items])

  return (
    <div className="feedback-marks" ref={ref}>
      {activeShape && <span className={`feedback-draft-shape is-${activeShape.kind}`} style={{
        left: activeShape.x, top: activeShape.y,
        ...(activeShape.kind === 'rect' && { width: activeShape.width, height: activeShape.height }),
      }} />}
      {items.map(({ comment, number }) => {
        const point = positions[comment.id] ?? comment.feedback!.shape
        return (
          <button type="button" key={comment.id} data-pin-id={comment.id} className={`feedback-pin feedback-number ${comment.status === 'resolved' ? 'is-resolved' : ''}`}
            style={{ left: `clamp(12px, ${point.x}px, 100% - 12px)`, top: `clamp(12px, ${point.y}px, 100% - 12px)` }}
            title={comment.body} aria-label={`Feedback ${number}: ${comment.body}`}
            onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onFocus(comment) }}>
            {number}
          </button>
        )
      })}
    </div>
  )
}
