/**
 * Journeys: named, ordered paths through screens ("First run", "Log a habit").
 * Activating one numbers its screens on the canvas, dims the rest, and draws
 * the path; steps with no button/link connecting them show as "no link".
 * Journeys are ordered (drag, or ↑/↓ from the keyboard); "Arrange by journey"
 * lays the canvas out one row per journey in that order.
 */
import { useState } from 'react'
import type { SceneMutation } from './scene/mutations'
import { journeyGaps } from './scene/tree/lint'
import type { Journey, Scene, Selection } from './scene/types'
import { SideAddButton, SideSection } from './SideSection'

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
  byJourney,
  onToggleByJourney,
  onClose,
  embedded = false,
  collapsed = false,
  onToggleCollapsed,
}: {
  scene: Scene
  selection: Selection
  mutate: Mutate
  activeId: string | null
  onActivate: (id: string | null) => void
  onFocusScreen: (screenId: string) => void
  allPages: boolean
  onShowAll: () => void
  byJourney: boolean
  onToggleByJourney: () => void
  onClose: () => void
  /** A section of the left panel instead of a floating panel. */
  embedded?: boolean
  collapsed?: boolean
  onToggleCollapsed?: () => void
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

  const reorder = (from: number, to: number) => {
    if (from === to || to < 0 || to >= journeys.length) return
    const ids = journeys.map((j) => j.id)
    const [id] = ids.splice(from, 1)
    ids.splice(to, 0, id!)
    void mutate({ op: 'reorderJourneys', journeyIds: ids })
  }
  // Drag to reorder: the journey being dragged, and the slot it would drop into (0..length).
  const [dragging, setDragging] = useState<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  // A row is draggable only from its header, so the name field and the steps keep text selection and clicks.
  const [grabbable, setGrabbable] = useState<string | null>(null)
  const endDrag = () => {
    setDragging(null)
    setDropAt(null)
  }

  const arrangeBtn = journeys.length > 0 && (
    <button
      type="button"
      className={`journey-btn ${byJourney ? 'is-on' : ''}`}
      aria-pressed={byJourney}
      title={
        byJourney
          ? 'Back to the saved layout'
          : 'One row per journey, in this order, on screen only (screen positions are kept)'
      }
      onClick={onToggleByJourney}
    >
      {embedded ? 'Arrange' : 'Arrange by journey'}
    </button>
  )

  const list = (
    <>
      {journeys.length === 0 && (
        <p className="journeys-empty">
          A journey is an ordered path through screens, like “First run” or “Log a habit”. Select a screen and
          create one, or ask your agent.
        </p>
      )}
      {journeys.map((j, index) => {
        const active = j.id === activeId
        const gaps = journeyGaps(scene, j)
        const gapAt = new Set(gaps.map((g) => g.index))
        const pages = new Set(j.steps.map(pageOf))
        return (
          <div
            key={j.id}
            className={[
              'journey',
              journeys.length > 1 ? 'is-reorderable' : '',
              active ? 'is-active' : '',
              dragging === index ? 'is-dragging' : '',
              dropAt === index && dragging !== null ? 'drop-before' : '',
              dropAt === index + 1 && index === journeys.length - 1 && dragging !== null ? 'drop-after' : '',
            ].join(' ')}
            onClick={() => !active && onActivate(j.id)}
            draggable={grabbable === j.id}
            onPointerDownCapture={(e) => {
              const t = e.target as HTMLElement
              setGrabbable(journeys.length > 1 && !t.closest('input, .journey-steps, .journey-actions') ? j.id : null)
            }}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', j.name)
              setDragging(index)
            }}
            onDragOver={(e) => {
              if (dragging === null) return
              e.preventDefault()
              const r = e.currentTarget.getBoundingClientRect()
              setDropAt(e.clientY < r.top + r.height / 2 ? index : index + 1)
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (dragging !== null && dropAt !== null) reorder(dragging, dropAt > dragging ? dropAt - 1 : dropAt)
              endDrag()
            }}
            onDragEnd={() => {
              endDrag()
              setGrabbable(null)
            }}
          >
            <div className="journey-title">
              {active ? (
                <NameInput value={j.name} onCommit={(name) => void mutate({ op: 'updateJourney', journeyId: j.id, props: { name } })} />
              ) : (
                <span className="journey-name">{j.name}</span>
              )}
              {journeys.length > 1 && (
                <span className="journey-order">
                  <button
                    type="button"
                    className="journey-icon-btn"
                    title="Move journey up"
                    aria-label={`Move “${j.name}” up`}
                    disabled={index === 0}
                    onClick={(e) => {
                      e.stopPropagation()
                      reorder(index, index - 1)
                    }}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="journey-icon-btn"
                    title="Move journey down"
                    aria-label={`Move “${j.name}” down`}
                    disabled={index === journeys.length - 1}
                    onClick={(e) => {
                      e.stopPropagation()
                      reorder(index, index + 1)
                    }}
                  >
                    ↓
                  </button>
                </span>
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
    </>
  )

  const createBtn = (
    <div className="journey-actions">
      <button type="button" className="journey-btn is-primary" onClick={() => void create()}>
        + New journey{selectedScreen ? ' from selected screen' : ''}
      </button>
    </div>
  )

  if (embedded) {
    return (
      <SideSection
        title="Journeys"
        count={journeys.length || undefined}
        collapsed={collapsed}
        onToggle={() => onToggleCollapsed?.()}
        className="journeys-section"
        actions={
          <>
            {arrangeBtn}
            <SideAddButton
              label={selectedScreen ? 'New journey from selected screen' : 'New journey'}
              onClick={() => void create()}
            />
          </>
        }
      >
        {list}
        {journeys.length === 0 && createBtn}
      </SideSection>
    )
  }

  return (
    <aside className="journeys-panel" aria-label="Journeys">
      <header className="journeys-head">
        <strong>Journeys</strong>
        <span className="journeys-head-actions">
          {arrangeBtn}
          <button type="button" className="chrome-btn" onClick={onClose} aria-label="Close journeys">
            ✕
          </button>
        </span>
      </header>
      {list}
      {createBtn}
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
