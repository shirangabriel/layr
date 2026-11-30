/**
 * Project components: reusable trees built from catalog primitives (e.g. `JobCard`,
 * `StatusChip`), with typed props, variants and slots. Screens place them with an
 * `Instance` node; renderers and lint see the instance expanded into primitives, so
 * an edit to the main component reaches every instance (Figma-style).
 *
 * Pure: shared by the canvas, the server (lint, mutations) and tests.
 */
import type { TargetPlatform } from '../../projects/types.ts'
import { resolveNode, validateTree } from './ops.ts'
import type { NodeMap, PropType, TreeNode } from './types.ts'

/** A prop of a project component. Nodes in its tree read it with `{ "$prop": "<name>" }`. */
export interface ComponentPropDef {
  type: PropType
  default?: unknown
  description?: string
}

/**
 * One variant axis (e.g. `status`). `patches[option][nodeId]` are partial props applied
 * to that node of the component's tree when the option is selected; `hidden: true`
 * removes a node for that option.
 */
export interface VariantAxis {
  options: string[]
  /** Defaults to the first option. */
  default?: string
  patches?: Record<string, Record<string, Record<string, unknown>>>
}

export interface ComponentDef {
  /** PascalCase, unique in the project; instances refer to it with `of`. */
  name: string
  description?: string
  props?: Record<string, ComponentPropDef>
  variants?: Record<string, VariantAxis>
  root: string
  nodes: NodeMap
}

/** Separator between an instance id and a node id of its component (`job1›title`). */
export const INSTANCE_SEP = '›'
export const DEFAULT_SLOT = 'content'
const MAX_DEPTH = 8

export const isPropRef = (v: unknown): v is { $prop: string } =>
  !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as { $prop?: unknown }).$prop === 'string'

function fail(msg: string): never {
  throw new Error(msg)
}

/** Slot names a component's tree declares, in order. */
export function slotsOf(def: ComponentDef): string[] {
  return Object.values(def.nodes)
    .filter((n) => n.component === 'Slot')
    .map((n) => (typeof n.name === 'string' && n.name ? n.name : DEFAULT_SLOT))
}

/** Structural checks for a component definition; throws with a readable message. */
export function validateComponentDef(def: ComponentDef, all: ComponentDef[]): void {
  if (!def || typeof def !== 'object') fail('component must be an object')
  if (typeof def.name !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(def.name)) {
    fail(`component name must be PascalCase (got ${JSON.stringify(def.name)})`)
  }
  validateTree(`component ${def.name}`, def.root, def.nodes)
  for (const [axis, v] of Object.entries(def.variants ?? {})) {
    if (!Array.isArray(v.options) || !v.options.length || !v.options.every((o) => typeof o === 'string')) {
      fail(`${def.name}: variant "${axis}" needs options (a non-empty list of strings)`)
    }
    if (v.default !== undefined && !v.options.includes(v.default)) fail(`${def.name}: variant "${axis}" default "${v.default}" is not an option`)
    for (const [opt, byNode] of Object.entries(v.patches ?? {})) {
      if (!v.options.includes(opt)) fail(`${def.name}: variant "${axis}" patches unknown option "${opt}"`)
      for (const nodeId of Object.keys(byNode ?? {})) {
        if (!def.nodes[nodeId]) fail(`${def.name}: variant "${axis}.${opt}" patches unknown node "${nodeId}"`)
      }
    }
  }
  for (const [name, p] of Object.entries(def.props ?? {})) {
    if (!p || (typeof p.type !== 'string' && !Array.isArray(p.type))) fail(`${def.name}: prop "${name}" needs a type`)
  }
  for (const n of Object.values(def.nodes)) {
    for (const v of Object.values(n)) {
      if (isPropRef(v) && !def.props?.[v.$prop]) fail(`${def.name}: node "${n.id}" reads undeclared prop "${v.$prop}"`)
    }
  }
  const seen = slotsOf(def)
  const dup = seen.find((s, i) => seen.indexOf(s) !== i)
  if (dup) fail(`${def.name}: two slots named "${dup}"`)
  // Nested instances must not loop back to this component.
  const visit = (name: string, path: string[]) => {
    if (path.includes(name)) fail(`component cycle: ${[...path, name].join(' → ')}`)
    const d = name === def.name ? def : all.find((c) => c.name === name)
    for (const n of Object.values(d?.nodes ?? {})) {
      if (n.component === 'Instance' && typeof n.of === 'string') visit(n.of, [...path, name])
    }
  }
  visit(def.name, [])
}

/** Values of a component's props for an instance: declared defaults ← instance `props`. */
export function instanceValues(def: ComponentDef, inst: TreeNode): Record<string, unknown> {
  const given = (inst.props && typeof inst.props === 'object' ? inst.props : {}) as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [k, p] of Object.entries(def.props ?? {})) out[k] = k in given ? given[k] : p.default
  return out
}

/** Selected option per variant axis: axis default (or first option) ← instance `variant`. */
export function instanceVariant(def: ComponentDef, inst: TreeNode): Record<string, string> {
  const given = (inst.variant && typeof inst.variant === 'object' ? inst.variant : {}) as Record<string, unknown>
  const out: Record<string, string> = {}
  for (const [axis, v] of Object.entries(def.variants ?? {})) {
    const g = given[axis]
    out[axis] = typeof g === 'string' && v.options.includes(g) ? g : (v.default ?? v.options[0]!)
  }
  return out
}

function bind(value: unknown, values: Record<string, unknown>): unknown {
  return isPropRef(value) ? values[value.$prop] : value
}

/** A def node with props bound, variant patches applied (also inside override layers). */
function instantiate(n: TreeNode, values: Record<string, unknown>, patch: Record<string, unknown> | undefined): TreeNode {
  const out: TreeNode = { ...n }
  for (const [k, v] of Object.entries(out)) {
    if (isPropRef(v)) {
      const b = bind(v, values)
      if (b === undefined) delete out[k]
      else out[k] = b
    }
  }
  if (n.overrides) {
    out.overrides = Object.fromEntries(
      Object.entries(n.overrides).map(([key, layer]) => [
        key,
        Object.fromEntries(Object.entries(layer ?? {}).map(([k, v]) => [k, bind(v, values)])),
      ]),
    )
  }
  if (patch) {
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'id' || k === 'component' || k === 'children') continue
      if (v === null) delete out[k]
      else out[k] = k === 'layout' ? { ...(out.layout ?? {}), ...(v as object) } : bind(v, values)
    }
  }
  return out
}

export interface ExpandedTree {
  root: string
  nodes: NodeMap
  /** Node id inside an instance → the screen-level Instance node that owns it (for selection). */
  owner: Record<string, string>
  /** Node id inside an instance → `Component›nodeId`, for messages. */
  origin: Record<string, string>
}

/**
 * Replace every `Instance` node reachable from `root` with its component's tree, for one
 * layout (instance overrides resolved first, so `props` / `variant` may differ per layout).
 * The instance keeps its id on the component's root node; inner nodes are `<instance>›<node>`.
 * Slot children are the instance's own screen nodes, and stay selectable themselves.
 * A missing component leaves the Instance node in place (renderers draw a placeholder).
 */
export function expandInstances(
  root: string,
  nodes: NodeMap,
  components: ComponentDef[] | undefined,
  platform: TargetPlatform,
  orientation: 'portrait' | 'landscape',
): ExpandedTree {
  const hasInstance = Object.values(nodes).some((n) => n.component === 'Instance')
  if (!hasInstance || !components?.length) return { root, nodes, owner: {}, origin: {} }
  const byName = new Map(components.map((c) => [c.name, c]))
  const out: NodeMap = { ...nodes }
  const owner: Record<string, string> = {}
  const origin: Record<string, string> = {}

  /** Expand node `id` (already in `out`) in place; `topOwner` = screen-level instance it belongs to. */
  const visit = (id: string, topOwner: string | undefined, depth: number) => {
    const raw = out[id]
    if (!raw) return
    if (raw.component !== 'Instance') {
      for (const c of raw.children ?? []) visit(c, topOwner, depth)
      return
    }
    const inst = resolveNode(raw, platform, orientation)
    const def = typeof inst.of === 'string' ? byName.get(inst.of) : undefined
    if (!def || depth > MAX_DEPTH) {
      for (const c of raw.children ?? []) visit(c, topOwner, depth)
      return
    }
    const values = instanceValues(def, inst)
    const selected = instanceVariant(def, inst)
    const patchFor = (defId: string) => {
      let merged: Record<string, unknown> | undefined
      for (const [axis, opt] of Object.entries(selected)) {
        const p = def.variants?.[axis]?.patches?.[opt]?.[defId]
        if (p) merged = { ...(merged ?? {}), ...p }
      }
      return merged
    }
    const slotKids = (name: string) =>
      (raw.children ?? []).filter((c) => {
        const s = out[c]?.slot
        return (typeof s === 'string' && s ? s : DEFAULT_SLOT) === name
      })
    const own = topOwner ?? id
    const newId = (defId: string) => (defId === def.root ? id : `${id}${INSTANCE_SEP}${defId}`)

    for (const [defId, dn] of Object.entries(def.nodes)) {
      const nid = newId(defId)
      let node = instantiate(dn, values, patchFor(defId))
      if (dn.component === 'Slot') {
        const name = typeof dn.name === 'string' && dn.name ? dn.name : DEFAULT_SLOT
        const { name: _n, ...rest } = node
        const kids = slotKids(name)
        // An unfilled slot takes no space.
        node = { ...rest, component: 'Stack', gap: rest.gap ?? 'none', children: kids, ...(kids.length ? {} : { hidden: true }) }
      } else if (dn.children) {
        node = { ...node, children: dn.children.map(newId) }
      }
      node.id = nid
      if (defId === def.root) {
        node = {
          ...node,
          layout: { ...(node.layout ?? {}), ...(inst.layout ?? {}) },
          ...(inst.style ? { style: { ...(node.style ?? {}), ...inst.style } } : {}),
          ...(inst.action ? { action: inst.action } : {}),
          ...(inst.hidden ? { hidden: true } : {}),
          ...(raw.slot !== undefined ? { slot: raw.slot } : {}),
        }
        if (!Object.keys(node.layout ?? {}).length) delete node.layout
      } else {
        owner[nid] = own
        origin[nid] = `${def.name}${INSTANCE_SEP}${defId}`
      }
      out[nid] = node
    }
    if (topOwner) {
      owner[id] = topOwner
      origin[id] ??= `${def.name}${INSTANCE_SEP}${def.root}`
    }
    // Recurse: nested instances inside the component, and the slot children (screen nodes).
    const rootNode = out[id]!
    const walkInner = (nid: string) => {
      const n = out[nid]
      if (!n) return
      if (n.component === 'Instance') return visit(nid, own, depth + 1)
      for (const c of n.children ?? []) {
        if (c.startsWith(`${id}${INSTANCE_SEP}`)) walkInner(c)
        else visit(c, topOwner, depth) // slot child: a screen node
      }
    }
    if (rootNode.component === 'Instance') visit(id, own, depth + 1)
    else for (const c of rootNode.children ?? []) {
      if (c.startsWith(`${id}${INSTANCE_SEP}`)) walkInner(c)
      else visit(c, topOwner, depth)
    }
  }
  visit(root, undefined, 0)
  return { root, nodes: out, owner, origin }
}

/**
 * Detach: the instance becomes plain screen nodes (a copy of its component as it is now,
 * for the base layout). Inner ids become `<instance>/<node>`.
 */
export function detachInstance(
  root: string,
  nodes: NodeMap,
  instanceId: string,
  components: ComponentDef[],
): NodeMap {
  const inst = nodes[instanceId]
  if (!inst || inst.component !== 'Instance') fail(`not an Instance: ${instanceId}`)
  const def = components.find((c) => c.name === inst.of)
  if (!def) fail(`component not found: ${String(inst.of)}`)
  // Expand just this instance: a tree rooted at it.
  const sub = expandInstances(instanceId, nodes, components, 'mobile', 'portrait')
  const rename = (id: string) => id.replaceAll(INSTANCE_SEP, '/')
  const next: NodeMap = { ...nodes }
  const walk = (id: string) => {
    const n = sub.nodes[id]!
    const copy: TreeNode = { ...n, id: rename(id) }
    if (n.children) copy.children = n.children.map(rename)
    if (rename(id) !== id || id === instanceId) {
      if (next[rename(id)] && id !== instanceId) fail(`node already exists: ${rename(id)}`)
      next[rename(id)] = copy
    }
    for (const c of n.children ?? []) if (c.includes(INSTANCE_SEP) || sub.owner[c]) walk(c)
  }
  walk(instanceId)
  validateTree('detach', root, next)
  return next
}
