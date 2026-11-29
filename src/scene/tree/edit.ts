/** Helpers for direct manipulation of layout trees (drag, duplicate, inline edit). */
import { CONTAINERS, type ComponentName, type NodeMap, type TreeNode } from './types.ts'

export function parentOf(nodes: NodeMap, id: string): TreeNode | undefined {
  return Object.values(nodes).find((n) => n.children?.includes(id))
}

export function isContainer(node: TreeNode | undefined): boolean {
  return !!node && CONTAINERS.has(node.component)
}

/** Ids of `id` and everything below it. */
export function subtree(nodes: NodeMap, id: string): string[] {
  const out: string[] = []
  const walk = (cur: string) => {
    out.push(cur)
    for (const c of nodes[cur]?.children ?? []) walk(c)
  }
  walk(id)
  return out
}

/**
 * The subtree as one nested node (children inline). `addNode` accepts this
 * shape, so it's how a deleted subtree is restored by undo.
 */
export function nestSubtree(nodes: NodeMap, id: string): TreeNode {
  const n = nodes[id]!
  return n.children
    ? ({ ...n, children: n.children.map((c) => nestSubtree(nodes, c)) } as unknown as TreeNode)
    : { ...n }
}

/** Next free id from `base`: `base-copy`, `base-copy-2`, … */
function freeId(base: string, taken: Set<string>): string {
  let id = `${base}-copy`
  let n = 2
  while (taken.has(id)) id = `${base}-copy-${n++}`
  taken.add(id)
  return id
}

/**
 * Copy of a nested subtree with ids made unique against `taken` (the target
 * screen's node ids). Used for duplicate and for paste (also across screens).
 */
export function withFreshIds(nested: TreeNode, taken: Iterable<string>): TreeNode {
  const used = new Set(taken)
  const copy = (n: TreeNode): TreeNode => {
    const next = { ...structuredClone(n), id: used.has(n.id) ? freeId(n.id, used) : n.id }
    used.add(next.id)
    if (n.children) next.children = (n.children as unknown as TreeNode[]).map(copy) as unknown as string[]
    return next
  }
  return copy(nested)
}

/** Deep copy of a subtree with fresh, unique ids (nested form, ready for addNode). */
export function duplicateSubtree(nodes: NodeMap, id: string): TreeNode {
  return withFreshIds(nestSubtree(nodes, id), Object.keys(nodes))
}

/** Which prop holds a component's main text (double-click to edit on canvas). */
export const TEXT_PROP: Partial<Record<ComponentName, string>> = {
  Text: 'text',
  Button: 'label',
  Link: 'text',
  Badge: 'text',
  TopBar: 'title',
  ListItem: 'title',
  Checkbox: 'label',
  Switch: 'label',
  Radio: 'label',
  TextField: 'placeholder',
  Image: 'alt',
}
