/**
 * Screen states: named variations of one screen (`loading`, `empty`, `error`, `submitting`)
 * that patch nodes of its tree instead of duplicating the screen. A node that only exists in
 * a state lives in the tree with `hidden: true` and the state sets `hidden: false`.
 *
 * Pure: shared by the canvas, the server (mutations, lint) and tests.
 */
import type { NodeMap, TreeNode } from './types.ts'

export interface ScreenState {
  /** e.g. `loading`; unique per screen. `default` is the tree itself. */
  name: string
  description?: string
  /** Partial props per node id (`layout` / `style` merge one level; `null` removes a prop). */
  nodes: Record<string, Record<string, unknown>>
}

export const DEFAULT_STATE = 'default'
const FORBIDDEN = new Set(['id', 'component', 'children'])

function fail(msg: string): never {
  throw new Error(msg)
}

/** Throws when a state is malformed or patches nodes the screen doesn't have. */
export function validateScreenState(screenId: string, nodes: NodeMap | undefined, state: ScreenState): void {
  if (!state || typeof state !== 'object') fail('state must be an object { name, nodes }')
  if (typeof state.name !== 'string' || !/^[a-z][a-z0-9-]*$/.test(state.name)) {
    fail(`state name must be lowercase-kebab (e.g. "loading"), got ${JSON.stringify(state.name)}`)
  }
  if (state.name === DEFAULT_STATE) fail('"default" is the screen itself; name the state something else')
  if (!state.nodes || typeof state.nodes !== 'object') fail(`state ${state.name}: nodes must be { <nodeId>: { …props } }`)
  for (const [id, patch] of Object.entries(state.nodes)) {
    if (!nodes?.[id]) fail(`${screenId} state ${state.name}: node not found: ${id}`)
    if (!patch || typeof patch !== 'object') fail(`${screenId} state ${state.name}: patch for ${id} must be an object`)
    for (const k of Object.keys(patch)) if (FORBIDDEN.has(k)) fail(`${screenId} state ${state.name}: can't change ${k} of ${id}`)
  }
}

/** The tree's nodes with a state's patches applied (no state = unchanged). */
export function applyScreenState(nodes: NodeMap, state: ScreenState | undefined): NodeMap {
  if (!state) return nodes
  const out: NodeMap = { ...nodes }
  for (const [id, patch] of Object.entries(state.nodes)) {
    const base = out[id]
    if (!base) continue
    const next: TreeNode = { ...base }
    for (const [k, v] of Object.entries(patch)) {
      if (FORBIDDEN.has(k)) continue
      if (v === null) delete next[k]
      else if ((k === 'layout' || k === 'style') && typeof v === 'object' && !Array.isArray(v)) {
        next[k] = { ...((base[k] as object | undefined) ?? {}), ...(v as object) }
      } else next[k] = v
    }
    out[id] = next
  }
  return out
}

export function findState(states: ScreenState[] | undefined, name: string | null | undefined): ScreenState | undefined {
  return name && name !== DEFAULT_STATE ? states?.find((s) => s.name === name) : undefined
}
