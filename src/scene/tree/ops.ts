/** Pure operations on a screen's layout tree (scene v2 nodes). */
import { TRANSITIONS } from '../../motion/types.ts'
import type { TargetPlatform } from '../../projects/types.ts'
import {
  CONTAINERS,
  isComponent,
  isNodeAction,
  type NodeMap,
  type OverrideKey,
  type TreeNode,
} from './types.ts'

export interface TreeHost {
  id: string
  root?: string
  nodes?: NodeMap
}

function fail(msg: string): never {
  throw new Error(msg)
}

/** Validate a whole tree: known components, existing children, no cycles, all reachable. */
export function validateTree(screenId: string, root: string, nodes: NodeMap): void {
  if (!nodes[root]) fail(`${screenId}: root node not found: ${root}`)
  const seen = new Set<string>()
  const walk = (id: string, path: string[]) => {
    const node = nodes[id]
    if (!node) fail(`${screenId}: child not found: ${id} (under ${path.at(-1)})`)
    if (path.includes(id)) fail(`${screenId}: cycle at ${id}`)
    if (seen.has(id)) fail(`${screenId}: node has two parents: ${id}`)
    seen.add(id)
    if (node.id !== id) fail(`${screenId}: node key ${id} ≠ node.id ${node.id}`)
    if (!isComponent(node.component)) fail(`${screenId}: unknown component "${String(node.component)}" on ${id}`)
    if (node.action !== undefined && !isNodeAction(node.action)) {
      fail(`${screenId}: ${id}.action must be { "type": "navigate", "to": "<screenId>", "transition"?: ${TRANSITIONS.map((t) => `"${t}"`).join(' | ')} } or { "type": "back" }`)
    }
    if (node.children?.length && !CONTAINERS.has(node.component)) {
      fail(`${screenId}: ${node.component} can't have children (${id})`)
    }
    for (const c of node.children ?? []) walk(c, [...path, id])
  }
  walk(root, [])
  const orphans = Object.keys(nodes).filter((id) => !seen.has(id))
  if (orphans.length) fail(`${screenId}: unreachable nodes: ${orphans.join(', ')}`)
}

function requireTree(screen: TreeHost): { root: string; nodes: NodeMap } {
  if (!screen.root || !screen.nodes) fail(`Screen ${screen.id} has no layout tree (use replaceTree first)`)
  return { root: screen.root, nodes: screen.nodes }
}

function parentOf(nodes: NodeMap, id: string): string | undefined {
  return Object.values(nodes).find((n) => n.children?.includes(id))?.id
}

function subtreeIds(nodes: NodeMap, id: string): string[] {
  const out: string[] = []
  const walk = (cur: string) => {
    out.push(cur)
    for (const c of nodes[cur]?.children ?? []) walk(c)
  }
  walk(id)
  return out
}

/**
 * Accept a node plus optional inline descendants: `children` may hold ids or
 * full node objects (convenient for agents adding a whole section at once).
 */
function flattenNode(input: unknown, into: NodeMap): string {
  const node = input as TreeNode & { children?: unknown[] }
  if (!node || typeof node !== 'object' || typeof node.id !== 'string') fail('node needs a string id')
  if (into[node.id]) fail(`duplicate node id: ${node.id}`)
  const children = (node.children ?? []).map((c) => (typeof c === 'string' ? c : flattenNode(c, into)))
  into[node.id] = { ...node, ...(node.children ? { children } : {}) }
  return node.id
}

export function replaceTree<T extends TreeHost>(
  screen: T,
  root: string | TreeNode,
  nodes?: NodeMap | TreeNode[],
): T {
  const map: NodeMap = {}
  if (Array.isArray(nodes)) for (const n of nodes) flattenNode(n, map)
  else if (nodes) for (const n of Object.values(nodes)) map[n.id] = n
  const rootId = typeof root === 'string' ? root : flattenNode(root, map)
  validateTree(screen.id, rootId, map)
  return { ...screen, root: rootId, nodes: map }
}

export function addNode<T extends TreeHost>(screen: T, parentId: string, node: TreeNode, index?: number): T {
  const { root, nodes } = requireTree(screen)
  const parent = nodes[parentId] ?? fail(`parent not found: ${parentId}`)
  if (!CONTAINERS.has(parent.component)) fail(`${parent.component} can't have children (${parentId})`)
  const added: NodeMap = {}
  const id = flattenNode(node, added)
  for (const k of Object.keys(added)) if (nodes[k]) fail(`node already exists: ${k}`)
  const children = [...(parent.children ?? [])]
  children.splice(index ?? children.length, 0, id)
  const next = { ...nodes, ...added, [parentId]: { ...parent, children } }
  validateTree(screen.id, root, next)
  return { ...screen, nodes: next }
}

/**
 * Shallow-merge props. `layout` merges one level; `overrides` merges per key
 * (and per key's `layout`). A prop set to `null` is removed.
 */
/** Shallow merge where `null` removes a key (and `undefined` is ignored). */
function patch(base: Record<string, unknown> | object | undefined, changes: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(base ?? {}) }
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) delete out[k]
    else if (v !== undefined) out[k] = v
  }
  return out
}

/** Set `obj[key]`, or remove it when the value is missing or an empty object. */
function setOrDrop(obj: Record<string, unknown>, key: string, value: Record<string, unknown> | undefined) {
  if (value && Object.keys(value).length) obj[key] = value
  else delete obj[key]
}

export function updateNode<T extends TreeHost>(
  screen: T,
  nodeId: string,
  props: Record<string, unknown>,
): T {
  const { root, nodes } = requireTree(screen)
  const node = nodes[nodeId] ?? fail(`node not found: ${nodeId}`)
  if ('id' in props && props.id !== nodeId) fail('updateNode cannot change id')
  if ('children' in props) fail('use addNode / moveNode / removeNode to change children')
  const next: TreeNode = { ...node }
  for (const [k, v] of Object.entries(props)) {
    if (v === null) {
      delete next[k]
    } else if (k === 'layout') {
      setOrDrop(next, 'layout', patch(node.layout, v as Record<string, unknown>))
    } else if (k === 'overrides') {
      const merged = { ...(node.overrides ?? {}) } as Record<string, Record<string, unknown>>
      for (const [ok, ov] of Object.entries(v as Record<string, Record<string, unknown> | null>)) {
        if (ov === null) {
          delete merged[ok]
          continue
        }
        const prev = merged[ok] ?? {}
        const layer = patch(prev, { ...ov, layout: undefined })
        if (ov.layout !== undefined) {
          setOrDrop(layer, 'layout', ov.layout === null ? undefined : patch(prev.layout as Record<string, unknown>, ov.layout as Record<string, unknown>))
        } else if (prev.layout) {
          layer.layout = prev.layout
        }
        if (layer && Object.keys(layer).length) merged[ok] = layer
        else delete merged[ok]
      }
      setOrDrop(next, 'overrides', merged)
    } else {
      next[k] = v
    }
  }
  const map = { ...nodes, [nodeId]: next }
  validateTree(screen.id, root, map)
  return { ...screen, nodes: map }
}

export function moveNode<T extends TreeHost>(screen: T, nodeId: string, parentId: string, index?: number): T {
  const { root, nodes } = requireTree(screen)
  if (nodeId === root) fail('cannot move the root node')
  const target = nodes[parentId] ?? fail(`parent not found: ${parentId}`)
  if (!CONTAINERS.has(target.component)) fail(`${target.component} can't have children (${parentId})`)
  if (subtreeIds(nodes, nodeId).includes(parentId)) fail('cannot move a node into itself')
  const from = parentOf(nodes, nodeId) ?? fail(`node not found: ${nodeId}`)
  const next: NodeMap = { ...nodes }
  next[from] = { ...next[from]!, children: next[from]!.children!.filter((c) => c !== nodeId) }
  const children = [...(next[parentId]!.children ?? [])]
  children.splice(index ?? children.length, 0, nodeId)
  next[parentId] = { ...next[parentId]!, children }
  validateTree(screen.id, root, next)
  return { ...screen, nodes: next }
}

export function removeNode<T extends TreeHost>(screen: T, nodeId: string): T {
  const { root, nodes } = requireTree(screen)
  if (nodeId === root) fail('cannot remove the root node (use replaceTree)')
  const parent = parentOf(nodes, nodeId) ?? fail(`node not found: ${nodeId}`)
  const next: NodeMap = { ...nodes }
  for (const id of subtreeIds(nodes, nodeId)) delete next[id]
  next[parent] = { ...next[parent]!, children: next[parent]!.children!.filter((c) => c !== nodeId) }
  return { ...screen, nodes: next }
}

/** Node props for a platform/orientation: base ← `<platform>` ← `<platform>:<orientation>`. */
export function resolveNode(
  node: TreeNode,
  platform: TargetPlatform,
  orientation: 'portrait' | 'landscape',
): TreeNode {
  const o = node.overrides
  if (!o) return node
  const layers = [o[platform], o[`${platform}:${orientation}` as OverrideKey]].filter(Boolean)
  if (!layers.length) return node
  let out: TreeNode = { ...node }
  for (const layer of layers) {
    // Overrides adjust props; they never change what the node is or its children.
    const { id: _id, component: _c, children: _k, action: _a, ...props } = layer as Record<string, unknown>
    out = {
      ...out,
      ...props,
      layout: { ...(out.layout ?? {}), ...(layer!.layout ?? {}) },
    } as TreeNode
  }
  return out
}
