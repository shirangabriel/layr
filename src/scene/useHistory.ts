/**
 * Undo / redo for canvas edits.
 *
 * Wraps `mutate`: every user mutation records the scene before and after.
 * Undo does a three-way restore: only the screens and pages that *this* action
 * changed are put back, applied on top of the current scene. Edits made since
 * by someone else (e.g. an agent on another screen) survive the undo.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { SceneMutation } from './mutations'
import type { Scene } from './types'

const LIMIT = 100
/** Navigation, not edits. */
const NOT_UNDOABLE = new Set<SceneMutation['op']>(['setActivePage'])

interface Summary {
  canUndo: boolean
  canRedo: boolean
  undoLabel?: string
  redoLabel?: string
}
const EMPTY_SUMMARY: Summary = { canUndo: false, canRedo: false }

interface Entry {
  label: string
  before: Scene
  after: Scene
}

const LABELS: Partial<Record<SceneMutation['op'], string>> = {
  addNode: 'Add',
  removeNode: 'Delete',
  moveNode: 'Move',
  updateNode: 'Edit',
  replaceTree: 'Replace screen content',
  addScreen: 'Add screen',
  removeScreen: 'Delete screen',
  updateScreen: 'Edit screen',
  addElement: 'Add element',
  removeElement: 'Delete element',
  updateElement: 'Edit element',
  addPage: 'Add page',
  updatePage: 'Rename page',
  removePage: 'Delete page',
  reorderPages: 'Reorder pages',
  replaceScene: 'Replace scene',
  setOrientation: 'Rotate screen',
  setDevice: 'Change device',
  addJourney: 'Add journey',
  updateJourney: 'Edit journey',
  removeJourney: 'Delete journey',
  reorderJourneys: 'Reorder journeys',
}

function labelOf(list: SceneMutation[]): string {
  const ops = [...new Set(list.filter((m) => !NOT_UNDOABLE.has(m.op)).map((m) => m.op))]
  if (ops.length === 1) return LABELS[ops[0]!] ?? 'Edit'
  if (ops.includes('removeScreen')) return 'Delete screen'
  if (ops.includes('addScreen')) return 'Add screen'
  return 'Edit'
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Apply the change `from → to` onto `current`, touching only what the change touched. */
export function rebase(from: Scene, to: Scene, current: Scene): Scene {
  const fromById = new Map(from.screens.map((s) => [s.id, s]))
  const toById = new Map(to.screens.map((s) => [s.id, s]))
  const changed = new Set<string>()
  for (const id of new Set([...fromById.keys(), ...toById.keys()])) {
    if (!same(fromById.get(id), toById.get(id))) changed.add(id)
  }
  const screens = current.screens
    .filter((s) => !changed.has(s.id) || toById.has(s.id))
    .map((s) => (changed.has(s.id) ? toById.get(s.id)! : s))
  for (const id of changed) {
    if (toById.has(id) && !screens.some((s) => s.id === id)) screens.push(toById.get(id)!)
  }
  const pages = same(from.pages, to.pages) ? current.pages : to.pages
  const pageIds = new Set(pages.map((p) => p.id))
  const activePageId = pageIds.has(current.activePageId) ? current.activePageId : (to.activePageId ?? pages[0]!.id)
  // Journeys: put back only the journeys this change touched.
  const jFrom = new Map((from.journeys ?? []).map((j) => [j.id, j]))
  const jTo = new Map((to.journeys ?? []).map((j) => [j.id, j]))
  const jChanged = new Set([...jFrom.keys(), ...jTo.keys()].filter((id) => !same(jFrom.get(id), jTo.get(id))))
  const ids = (list?: Scene['journeys']) => (list ?? []).map((j) => j.id)
  const orderChanged = !same(ids(from.journeys), ids(to.journeys))
  let journeys = current.journeys
  if (jChanged.size || orderChanged) {
    const kept = (current.journeys ?? []).filter((j) => !jChanged.has(j.id) || jTo.has(j.id)).map((j) => (jChanged.has(j.id) ? jTo.get(j.id)! : j))
    for (const id of jChanged) if (jTo.has(id) && !kept.some((j) => j.id === id)) kept.push(jTo.get(id)!)
    // keep the target's order (a reorder changes no journey, only where it sits)
    const order = (to.journeys ?? []).map((j) => j.id)
    kept.sort((a, b) => (order.indexOf(a.id) + 1 || 1e9) - (order.indexOf(b.id) + 1 || 1e9))
    journeys = kept
  }
  return {
    ...current,
    pages,
    activePageId,
    screens: screens.filter((s) => pageIds.has(s.pageId)),
    ...(journeys ? { journeys } : {}),
  }
}

export function useHistory(
  scene: Scene,
  rawMutate: (mutations: SceneMutation | SceneMutation[]) => Promise<Scene>,
  projectId: string,
) {
  const sceneRef = useRef(scene)
  // One history per project: switching projects and back keeps each one's stack.
  const stacks = useRef(new Map<string, { undo: Entry[]; redo: Entry[] }>())
  const projectRef = useRef(projectId)
  useEffect(() => {
    sceneRef.current = scene
    projectRef.current = projectId
  })
  const stack = () => {
    let s = stacks.current.get(projectRef.current)
    if (!s) stacks.current.set(projectRef.current, (s = { undo: [], redo: [] }))
    return s
  }
  // What the undo/redo buttons show, per project (refreshed after every change).
  const [summary, setSummary] = useState<Record<string, Summary>>({})
  const bump = () => {
    const s = stack()
    setSummary((m) => ({
      ...m,
      [projectRef.current]: {
        canUndo: s.undo.length > 0,
        canRedo: s.redo.length > 0,
        undoLabel: s.undo.at(-1)?.label,
        redoLabel: s.redo.at(-1)?.label,
      },
    }))
  }

  const mutate = useCallback(
    async (mutations: SceneMutation | SceneMutation[]) => {
      const list = Array.isArray(mutations) ? mutations : [mutations]
      const before = sceneRef.current
      const after = await rawMutate(mutations)
      sceneRef.current = after // back-to-back edits must see this one as their "before"
      const undoable = list.some((m) => !NOT_UNDOABLE.has(m.op))
      const changed =
        !same(before.screens, after.screens) ||
        !same(before.pages, after.pages) ||
        !same(before.journeys ?? [], after.journeys ?? [])
      if (undoable && changed) {
        const s = stack()
        s.undo = [...s.undo.slice(-(LIMIT - 1)), { label: labelOf(list), before, after }]
        s.redo = []
        bump()
      }
      return after
    },
    [rawMutate],
  )

  const step = useCallback(
    async (dir: 'undo' | 'redo') => {
      const s = stack()
      const entry = (dir === 'undo' ? s.undo : s.redo).at(-1)
      if (!entry) return null
      const target =
        dir === 'undo'
          ? rebase(entry.after, entry.before, sceneRef.current)
          : rebase(entry.before, entry.after, sceneRef.current)
      sceneRef.current = await rawMutate({ op: 'replaceScene', scene: target })
      if (dir === 'undo') {
        s.undo = s.undo.slice(0, -1)
        s.redo = [...s.redo, entry]
      } else {
        s.redo = s.redo.slice(0, -1)
        s.undo = [...s.undo, entry]
      }
      bump()
      return entry.label
    },
    [rawMutate],
  )

  return {
    mutate,
    undo: useCallback(() => step('undo'), [step]),
    redo: useCallback(() => step('redo'), [step]),
    ...(summary[projectId] ?? EMPTY_SUMMARY),
  }
}
