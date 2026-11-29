/**
 * Journeys: named, ordered paths through screens ("First run", "Log a habit").
 * Activating one numbers its screens on the canvas, dims the rest, and draws
 * the path; steps with no button/link connecting them show as "no link".
 */
import { useState } from 'react'
import type { SceneMutation } from './scene/mutations'
import { journeyGaps } from './scene/tree/lint'
import type { Journey, Scene, Selection } from './scene/types'

type Mutate = (m: SceneMutation | SceneMutation[]) => Promise<Scene>

export function JourneysPanel({
  scene,
  selection,
  mutate,
  activeId,
  onActivate,
  onFocusScreen,
  allPages,
  onShowAll,
  onClose,
}: {
  scene: Scene
  selection: Selection
  mutate: Mutate
  activeId: string | null
  onActivate: (id: string | null) => void
  onFocusScreen: (screenId: string) => void
  allPages: boolean
  onShowAll: () => void
  onClose: () => void
}) {
  const journeys = scene.journeys ?? []
  const screenName = (id: string) => scene.screens.find((s) => s.id === id)?.name ?? id
  const pageOf = (id: string) => scene.screens.find((s) => s.id === id)?.pageId
  const selectedScreen = selection?.screenId ?? null

  const create = async () => {
    const name = `Journey ${journeys.length + 1}`
    const next = await mutate({ op: 'addJourney', journey: { name, steps: selectedScreen ? [selectedScreen] : [] } })
    const added = next.journeys?.at(-1)
    if (added) onActivate(added.id)
  }

  const setSteps = (j: Journey, steps: string[]) =>
    void mutate({ op: 'updateJourney', journeyId: j.id, props: { steps } })

  return (
    <aside className="journeys-panel" aria-label="Journeys">
      <header className="journeys-head">
        <strong>Journeys</strong>
        <button type="button" className="chrome-btn" onClick={onClose} aria-label="Close journeys">
          ✕
        </button>
      </header>
      {journeys.length === 0 && (
        <p className="journeys-empty">
          A journey is an ordered path through screens, like “First run” or “Log a habit”. Select a screen and
          create one, or ask your agent.
        </p>
      )}
      {journeys.map((j) => {
        const active = j.id === activeId
        const gaps = journeyGaps(scene, j)
        const gapAt = new Set(gaps.map((g) => g.index))
        const pages = new Set(j.steps.map(pageOf))
        return (
          <div
            key={j.id}
            className={`journey ${active ? 'is-active' : ''}`}
            onClick={() => !active && onActivate(j.id)}
          >
            <div className="journey-title">
              {active ? (
                <NameInput value={j.name} onCommit={(name) => void mutate({ op: 'updateJourney', journeyId: j.id, props: { name } })} />
              ) : (
                <span className="journey-name">{j.name}</span>
              )}
              <button
                type="button"
                className="journey-icon-btn"
                title={active ? 'Stop highlighting' : 'Highlight on canvas'}
                onClick={(e) => {
                  e.stopPropagation()
                  onActivate(active ? null : j.id)
                }}
              >
                {active ? '◉' : '○'}
              </button>
              <button
                type="button"
                className="journey-icon-btn"
                title="Delete journey"
                onClick={(e) => {
                  e.stopPropagation()
                  if (active) onActivate(null)
                  void mutate({ op: 'removeJourney', journeyId: j.id })
                }}
              >
                🗑
              </button>
            </div>
            <div className={`journey-meta ${gaps.length ? 'has-gaps' : ''}`}>
              {j.steps.length} {j.steps.length === 1 ? 'step' : 'steps'}
              {gaps.length > 0 && ` · ${gaps.length} not linked`}
              {pages.size > 1 && ` · ${pages.size} pages`}
            </div>
            {active && (
              <>
                <ol className="journey-steps">
                  {j.steps.map((id, i) => (
                    <li key={`${id}-${i}`}>
                      <span className="journey-step-num">{i + 1}</span>
                      <button type="button" className="journey-step-name" title="Show on canvas" onClick={() => onFocusScreen(id)}>
                        {screenName(id)}{' '}
                        {pages.size > 1 && <small>· {scene.pages.find((p) => p.id === pageOf(id))?.name}</small>}
                      </button>
                      <span className="journey-step-actions">
                        <button type="button" className="journey-icon-btn" title="Move up" disabled={i === 0} onClick={() => setSteps(j, move(j.steps, i, -1))}>
                          ↑
                        </button>
                        <button type="button" className="journey-icon-btn" title="Move down" disabled={i === j.steps.length - 1} onClick={() => setSteps(j, move(j.steps, i, 1))}>
                          ↓
                        </button>
                        <button type="button" className="journey-icon-btn" title="Remove step" onClick={() => setSteps(j, j.steps.filter((_, k) => k !== i))}>
                          ×
                        </button>
                      </span>
                      {gapAt.has(i) && (
                        <span className="journey-gap-note">↳ nothing here opens step {i + 2}: set “On tap” on a button</span>
                      )}
                    </li>
                  ))}
                </ol>
                <div className="journey-actions">
                  <button
                    type="button"
                    className="journey-btn"
                    disabled={!selectedScreen}
                    title={selectedScreen ? `Add “${screenName(selectedScreen)}”` : 'Select a screen on the canvas first'}
                    onClick={() => selectedScreen && setSteps(j, [...j.steps, selectedScreen])}
                  >
                    + Add selected screen
                  </button>
                  {pages.size > 1 && !allPages && (
                    <button type="button" className="journey-btn" onClick={onShowAll}>
                      Show all pages
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )
      })}
      <div className="journey-actions">
        <button type="button" className="journey-btn is-primary" onClick={() => void create()}>
          + New journey{selectedScreen ? ' from selected screen' : ''}
        </button>
      </div>
    </aside>
  )
}

function move<T>(list: T[], i: number, by: number): T[] {
  const next = [...list]
  const [item] = next.splice(i, 1)
  next.splice(i + by, 0, item!)
  return next
}

function NameInput({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  return (
    <input
      value={draft}
      aria-label="Journey name"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => (draft.trim() && draft !== value ? onCommit(draft.trim()) : setDraft(value))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setDraft(value)
          setTimeout(() => (e.target as HTMLInputElement).blur())
        }
      }}
      onClick={(e) => e.stopPropagation()}
    />
  )
}
