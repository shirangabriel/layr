/**
 * One-time "What's new" card. Shown until dismissed; bump RELEASE when a
 * release adds features worth pointing at, and the card shows once more.
 */
import { useState } from 'react'

const RELEASE = '2026-11-flows-figma'
const KEY = 'layr-whats-new-seen'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

type Props = {
  onShowFlows: () => void
  onOpenJourneys: () => void
  onImportFigma: () => void
}

export function WhatsNew({ onShowFlows, onOpenJourneys, onImportFigma }: Props) {
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) !== RELEASE)
  if (!open) return null
  const close = () => {
    localStorage.setItem(KEY, RELEASE)
    setOpen(false)
  }
  const go = (fn: () => void) => () => {
    fn()
    close()
  }
  return (
    <aside className="whats-new" role="dialog" aria-label="What's new">
      <div className="whats-new-head">
        <h2>What’s new</h2>
        <button type="button" className="chrome-btn" onClick={close} aria-label="Dismiss">
          ✕
        </button>
      </div>
      <ul>
        <li>
          <strong>Flows.</strong> Give an element an <em>On tap</em> link in the properties panel and it
          draws as an arrow to the next screen.{' '}
          <button type="button" className="whats-new-link" onClick={go(onShowFlows)}>
            Show all arrows ({isMac ? '⇧F' : 'Shift+F'})
          </button>
        </li>
        <li>
          <strong>Journeys.</strong> Named, ordered paths through your screens, across pages.{' '}
          <button type="button" className="whats-new-link" onClick={go(onOpenJourneys)}>
            Open Journeys
          </button>
        </li>
        <li>
          <strong>Import from Figma.</strong> Export with the bundled plugin and drop the file on the
          canvas. No token needed.{' '}
          <button type="button" className="whats-new-link" onClick={go(onImportFigma)}>
            Import a file
          </button>
        </li>
        <li>
          Or just ask your agent: it knows all of these.
        </li>
      </ul>
    </aside>
  )
}
