import { useEffect, useState } from 'react'
import type { AgentCommand, ControllerHolder, ProtocolEvent } from './types'

export function useAgentProtocol() {
  const [controller, setController] = useState<ControllerHolder | null>(null)
  const [latestCommand, setLatestCommand] = useState<AgentCommand | null>(null)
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
          } else if (type === 'command') {
            setLatestCommand(parsed.data as AgentCommand)
          }
        } catch {
          // ignore malformed events
        }
      }

      es.addEventListener('hello', onEvent('hello'))
      es.addEventListener('controller', onEvent('controller'))
      es.addEventListener('command', onEvent('command'))
    }

    connect()

    void fetch('/api/v1/controller')
      .then((r) => r.json())
      .then((body: { holder?: ControllerHolder | null }) => {
        setController(body.holder ?? null)
      })
      .catch(() => {})

    void fetch('/api/v1/commands?status=pending')
      .then((r) => r.json())
      .then((body: { items?: AgentCommand[] }) => {
        const first = body.items?.[0]
        if (first) setLatestCommand(first)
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

  return { controller, latestCommand, connected, releaseController }
}
