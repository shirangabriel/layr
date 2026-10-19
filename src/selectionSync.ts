import type { Selection } from './scene/types'

/** Persist selection so the agent can read src/scene/selection.json */
export function syncSelection(selection: Selection) {
  void fetch('/api/selection', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(selection),
  }).catch(() => {
    // Dev server may be restarting; ignore
  })
}
