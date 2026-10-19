import { useState, type FormEvent, type KeyboardEvent } from 'react'
import type { Selection } from './scene/types'

interface Props {
  selection: Selection
}

export function CommandBubble({ selection }: Props) {
  const [text, setText] = useState('')
  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle')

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
    <form className="command-bubble" onSubmit={onSubmit}>
      <textarea
        className="command-bubble-input"
        rows={1}
        placeholder="Tell the agent… (Enter to send)"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <button type="submit" className="command-bubble-send" disabled={!text.trim()}>
        ↑
      </button>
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
