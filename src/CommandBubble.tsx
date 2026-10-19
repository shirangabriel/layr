import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import type { Selection } from './scene/types'

interface Props {
  selection: Selection
  /** Emphasize as the only primary action (e.g. fresh empty project) */
  spotlight?: boolean
  focusToken?: number
  /** Selected screen has no elements yet — nudge describe flow */
  emptyScreenSelected?: boolean
}

export function CommandBubble({
  selection,
  spotlight = false,
  focusToken = 0,
  emptyScreenSelected = false,
}: Props) {
  const [text, setText] = useState('')
  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle')
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!spotlight && focusToken === 0) return
    const t = window.setTimeout(() => {
      inputRef.current?.focus()
    }, 50)
    return () => window.clearTimeout(t)
  }, [spotlight, focusToken])

  const submit = async () => {
    const prompt = text.trim()
    if (!prompt) return

    try {
      const res = await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'pending',
          prompt,
          selection,
          at: new Date().toISOString(),
        }),
      })
      if (!res.ok) throw new Error('failed')
      setText('')
      setStatus('sent')
      window.setTimeout(() => setStatus('idle'), 2200)
    } catch {
      setStatus('error')
      window.setTimeout(() => setStatus('idle'), 2200)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void submit()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void submit()
    }
  }

  return (
    <form
      className={`command-bubble ${spotlight ? 'command-bubble-spotlight' : ''}`}
      onSubmit={onSubmit}
    >
      {spotlight && (
        <p className="command-bubble-lead">
          New project — tell the agent what to design
        </p>
      )}
      <div className="command-bubble-row">
        <textarea
          ref={inputRef}
          className="command-bubble-input"
          rows={spotlight ? 2 : 1}
          placeholder={
            spotlight
              ? 'e.g. Add a mobile login screen with email and password…'
              : emptyScreenSelected
                ? 'Describe this screen… (Enter to send)'
                : 'Tell the agent… (Enter to send)'
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button
          type="submit"
          className="command-bubble-send"
          disabled={!text.trim()}
        >
          ↑
        </button>
      </div>
      {status === 'sent' && (
        <span className="command-bubble-toast">Queued — agent will pick this up</span>
      )}
      {status === 'error' && (
        <span className="command-bubble-toast command-bubble-toast-error">
          Couldn’t queue — is the dev server running?
        </span>
      )}
    </form>
  )
}
