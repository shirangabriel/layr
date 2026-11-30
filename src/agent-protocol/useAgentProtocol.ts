import { useEffect, useRef, useState } from 'react'
import type { ControllerHolder, ProtocolEvent } from './types'

export type RenderRequest = {
  requestId: string
  screenIds: string[]
  scale: number
  /** Render this layout instead of what the canvas shows (off-screen; the user's view is untouched). */
  layout?: { platform: 'mobile' | 'web' | 'desktop'; orientation: 'portrait' | 'landscape' } | null
  /** Screen states to draw, in order (`state=` on the render route); null = as the canvas shows them. */
  items?: { screenId: string; state: string }[] | null
  /** Draw each screen at its full content height instead of the device height. */
  fullLength?: boolean
  /** `review`: reply with JSON screens (image + tap hotspots) for the HTML review export. */
  mode?: 'png' | 'review'
}

export function useAgentProtocol(onRender?: (req: RenderRequest) => void) {
  const onRenderRef = useRef(onRender)
  useEffect(() => {
    onRenderRef.current = onRender
  })
  const [controller, setController] = useState<ControllerHolder | null>(null)
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    let es: EventSource | null = null
    let closed = false

    const connect = () => {
      if (closed) return
      es = new EventSource('/api/v1/events')
      es.addEventListener('open', () => setConnected(true))
      es.addEventListener('error', () => setConnected(false))

      const onEvent = (type: string) => (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as ProtocolEvent
          if (type === 'hello') {
            const data = parsed.data as {
              controller?: ControllerHolder | null
            }
            setController(data.controller ?? null)
          } else if (type === 'controller') {
            setController((parsed.data as ControllerHolder | null) ?? null)
          }
        } catch {
          // ignore malformed events
        }
      }

      es.addEventListener('hello', onEvent('hello'))
      es.addEventListener('controller', onEvent('controller'))
      es.addEventListener('render', (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as ProtocolEvent<RenderRequest>
          onRenderRef.current?.(parsed.data)
        } catch {
          // ignore malformed events
        }
      })
    }

    connect()

    void fetch('/api/v1/controller')
      .then((r) => r.json())
      .then((body: { holder?: ControllerHolder | null }) => {
        setController(body.holder ?? null)
      })
      .catch(() => {})

    return () => {
      closed = true
      es?.close()
    }
  }, [])

  const releaseController = async () => {
    const res = await fetch('/api/v1/controller/release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force: true }),
    })
    if (!res.ok) throw new Error('Failed to release controller')
    setController(null)
  }

  return { controller, connected, releaseController }
}
