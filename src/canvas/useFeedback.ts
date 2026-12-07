import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Comment, FeedbackAnchor, FeedbackShape } from '../agent-protocol/types'
import { captureFeedback } from './captureScreens'

type Point = { x: number; y: number }
type Gesture = {
  pointerId: number
  frame: HTMLElement
  node: HTMLElement | null
  start: Point
  clientX: number
  clientY: number
}
type Draft = {
  frame: HTMLElement
  screenId: string
  feedback: FeedbackAnchor
  crop: Promise<{ data: string } | { error: string }>
}

function framePoint(frame: HTMLElement, x: number, y: number): Point {
  const box = frame.getBoundingClientRect()
  return {
    x: Math.min(frame.offsetWidth, Math.max(0, (x - box.left) * frame.offsetWidth / box.width)),
    y: Math.min(frame.offsetHeight, Math.max(0, (y - box.top) * frame.offsetHeight / box.height)),
  }
}

export function nodeBounds(frame: HTMLElement, node: HTMLElement) {
  const box = node.getBoundingClientRect()
  const topLeft = framePoint(frame, box.left, box.top)
  const bottomRight = framePoint(frame, box.right, box.bottom)
  return new DOMRect(topLeft.x, topLeft.y, bottomRight.x - topLeft.x, bottomRight.y - topLeft.y)
}

function rectangle(a: Point, b: Point): Extract<FeedbackShape, { kind: 'rect' }> {
  return { kind: 'rect', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) }
}

export function feedbackCropUrl(id: string) {
  return `/api/v1/feedback/${encodeURIComponent(id)}/crop.png`
}

async function request<T>(path: string, payload?: object): Promise<T> {
  const response = await fetch(path, payload && {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error ?? 'Could not update feedback.')
  return body as T
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Could not capture the frame.'
}

export function useFeedback(projectId: string, open: boolean) {
  const [data, setData] = useState<{ projectId: string; items: Comment[]; batchId: string | null }>()
  const [marking, setMarking] = useState(true)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [preview, setPreview] = useState<{ frame: HTMLElement; shape: FeedbackShape } | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const gesture = useRef<Gesture | null>(null)
  const markAvailable = open && marking && !draft && !!projectId

  useEffect(() => {
    if (!projectId) return
    let current = true
    let revision = 0
    const refresh = () => {
      const id = ++revision
      void request<NonNullable<typeof data>>('/api/v1/feedback?scope=all')
        .then((result) => {
          if (current && id === revision && result.projectId === projectId) setData(result)
        })
        .catch((err) => {
          if (current && id === revision) setError(message(err))
        })
    }
    const events = new EventSource('/api/v1/events')
    for (const type of ['open', 'comment', 'command']) events.addEventListener(type, refresh)
    refresh()
    return () => {
      current = false
      events.close()
    }
  }, [projectId])

  const cancelGesture = () => {
    gesture.current = null
    setPreview(null)
  }

  const session = open ? projectId : ''
  const [previousSession, setPreviousSession] = useState(session)
  if (previousSession !== session) {
    setPreviousSession(session)
    setPreview(null)
    setDraft(null)
    setMarking(true)
    setError('')
    setNotice('')
  }
  useEffect(() => {
    gesture.current = null
  }, [session])

  const perform = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await work()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  const begin = (e: PointerEvent) => {
    if (!markAvailable || e.button !== 0 || !(e.target instanceof Element)) return
    if (e.target.closest('.feedback-pin')) return
    const frame = e.target.closest<HTMLElement>('[data-feedback-frame]')
    if (!frame) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const node = e.target.closest<HTMLElement>('[data-el-id]')
    gesture.current = {
      pointerId: e.pointerId, frame, node: frame.contains(node) ? node : null,
      start: framePoint(frame, e.clientX, e.clientY), clientX: e.clientX, clientY: e.clientY,
    }
  }

  const move = (e: PointerEvent) => {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId) return
    e.stopPropagation()
    setPreview({ frame: g.frame, shape: rectangle(g.start, framePoint(g.frame, e.clientX, e.clientY)) })
  }

  const end = (e: PointerEvent) => {
    const g = gesture.current
    if (!g || g.pointerId !== e.pointerId) return
    e.stopPropagation()
    cancelGesture()
    const { frame, node, start } = g
    if (!frame.isConnected) return
    const box = rectangle(start, framePoint(frame, e.clientX, e.clientY))
    const area = Math.hypot(e.clientX - g.clientX, e.clientY - g.clientY) >= 5 && box.width > 0 && box.height > 0
    if (!area && !node) {
      setError('Click an element or drag to mark an area.')
      return
    }
    const shape = area ? box : { kind: 'point' as const, ...start }
    const region = area ? new DOMRect(box.x, box.y, box.width, box.height) : nodeBounds(frame, node!)
    const nodeIds = area
      ? Array.from(new Set([...frame.querySelectorAll<HTMLElement>('[data-el-id]')].filter((el) => {
          const bounds = nodeBounds(frame, el)
          return bounds.width > 0 && bounds.height > 0 && bounds.left < region.right && bounds.right > region.left &&
            bounds.top < region.bottom && bounds.bottom > region.top
        }).map((el) => el.dataset.elId!)))
      : [node!.dataset.elId!]
    setError('')
    setNotice('')
    setDraft({
      frame, screenId: frame.dataset.feedbackFrame!,
      feedback: {
        projectId, state: frame.dataset.feedbackState!, layout: frame.dataset.feedbackLayout!,
        fullLength: frame.dataset.feedbackFullLength === 'true', nodeIds, shape,
      },
      crop: captureFeedback(frame, region, shape).then((data) => ({ data }), (err) => ({ error: message(err) })),
    })
  }

  const save = (body: string) => {
    if (!draft || busy) return
    void perform(async () => {
      const crop = await draft.crop
      if ('error' in crop) throw new Error(`Could not capture the mark. ${crop.error}`)
      await request('/api/v1/feedback', { screenId: draft.screenId, feedback: draft.feedback, crop: crop.data, body })
      setDraft(null)
      setNotice('Pin saved.')
    })
  }

  const items = useMemo(() => data?.projectId === projectId ? [...data.items].reverse() : [], [data, projectId])
  return {
    items, draft, preview, marking, busy, notice, error, begin, move, end, cancelGesture, save,
    setError, cancelDraft: () => { setDraft(null); setError('') },
    toggleMarking: () => { cancelGesture(); setMarking(!marking) },
    send: () => void perform(async () => {
      await request('/api/v1/feedback/send', { projectId })
      setNotice('Batch sent. Say “check Layr” in chat.')
    }),
    reopen: (id: string) => void perform(async () => {
      await request(`/api/v1/comments/${encodeURIComponent(id)}/reopen`, {})
      setNotice('Pin reopened.')
    }),
  }
}

