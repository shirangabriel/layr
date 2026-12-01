import type { TargetPlatform } from '../projects/types.ts'
import {
  addElementAcrossPlatforms,
  normalizeScenePages,
  normalizeScreen,
  projectScreen,
  removeElementAcrossPlatforms,
  setLayout,
  syncScreenLayoutsFromProjection,
  updateElementAcrossPlatforms,
} from './platform-layout.ts'
import type { Journey, MobileScreen, Scene, ScenePage, ScreenOrientation, UIElement } from './types.ts'
import { screensOnActivePage } from './types.ts'
import { applyDeviceToScreen, applyOrientationToScreen } from './device-actions.ts'
import { DEVICE_PRESETS, getDevice, targetPlatformOf } from './devices.ts'
import { addNode, moveNode, removeNode, replaceTree, updateNode, validateTree } from './tree/ops.ts'
import type { NodeMap, TreeNode } from './tree/types.ts'
import { detachInstance, validateComponentDef, type ComponentDef } from './tree/components.ts'
import { validateScreenState, type ScreenState } from './tree/states.ts'
import { DEFAULT_PAGE_ID } from './types.ts'
import { ROW_Y_TOLERANCE, SCREEN_GAP } from './layout.ts'

const FIRST_SCREEN_AT = 80
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * A screen added without `x` / `y` goes after the last screen on its page, in that
 * screen's row, like the canvas does; the first screen on a page goes where a new project's does.
 */
function placeNewScreen(screen: MobileScreen, pageScreens: MobileScreen[]): MobileScreen {
  if (isNum(screen.x) && isNum(screen.y)) return screen
  const last = pageScreens[pageScreens.length - 1]
  const y = isNum(screen.y) ? screen.y : last ? last.y : FIRST_SCREEN_AT
  const row = pageScreens.filter((s) => Math.abs(s.y - y) <= ROW_Y_TOLERANCE)
  const x = isNum(screen.x)
    ? screen.x
    : row.length
      ? Math.max(...row.map((s) => s.x + s.width)) + SCREEN_GAP
      : FIRST_SCREEN_AT
  return { ...screen, x, y }
}

/** Which element list to mutate. Defaults to portrait `elements`. */
export type ElementSlot = 'elements' | 'landscapeElements'

export type MutationPlatformContext = {
  platform?: TargetPlatform
  platforms?: TargetPlatform[]
}

export type SceneMutation =
  | { op: 'replaceScene'; scene: Scene }
  | { op: 'addScreen'; screen: MobileScreen }
  | {
      op: 'updateScreen'
      screenId: string
      props: Partial<Omit<MobileScreen, 'id'>>
      platform?: TargetPlatform
      platforms?: TargetPlatform[]
    }
  | { op: 'removeScreen'; screenId: string }
  | {
      op: 'addElement'
      screenId: string
      element: UIElement
      slot?: ElementSlot
      platform?: TargetPlatform
      platforms?: TargetPlatform[]
    }
  | {
      op: 'updateElement'
      screenId: string
      elementId: string
      props: Record<string, unknown>
      slot?: ElementSlot
      platform?: TargetPlatform
      platforms?: TargetPlatform[]
    }
  | {
      op: 'removeElement'
      screenId: string
      elementId: string
      slot?: ElementSlot
      platform?: TargetPlatform
      platforms?: TargetPlatform[]
    }
  | { op: 'addPage'; page: ScenePage }
  | {
      op: 'updatePage'
      pageId: string
      props: Partial<Pick<ScenePage, 'name'>>
    }
  | { op: 'removePage'; pageId: string }
  // —— Scene v2 layout tree (docs/architecture-v2.md) ——
  | { op: 'replaceTree'; screenId: string; root: string | TreeNode; nodes?: NodeMap | TreeNode[] }
  | { op: 'addNode'; screenId: string; parentId: string; node: TreeNode; index?: number }
  | { op: 'updateNode'; screenId: string; nodeId: string; props: Record<string, unknown> }
  | { op: 'moveNode'; screenId: string; nodeId: string; parentId: string; index?: number }
  | { op: 'removeNode'; screenId: string; nodeId: string }
  | { op: 'reorderPages'; pageIds: string[] }
  // —— Frame: orientation + device (keeps chrome, safe areas and row spacing right) ——
  | { op: 'setOrientation'; screenId: string; orientation: ScreenOrientation }
  /** Omit `screenId` to resize every screen on the active page. */
  | { op: 'setDevice'; deviceId: string; screenId?: string }
  // —— Journeys (named paths through screens) ——
  | { op: 'addJourney'; journey: Partial<Journey> & { name: string } }
  | { op: 'updateJourney'; journeyId: string; props: Partial<Omit<Journey, 'id'>> }
  | { op: 'removeJourney'; journeyId: string }
  /** New order for `scene.journeys`; every journey id exactly once. */
  | { op: 'reorderJourneys'; journeyIds: string[] }
  | { op: 'setActivePage'; pageId: string }
  // —— Project components (reusable trees; screens place them with Instance nodes) ——
  | { op: 'defineComponent'; component: Omit<ComponentDef, 'root' | 'nodes'> & { root: string | TreeNode; nodes?: NodeMap | TreeNode[] } }
  | { op: 'updateComponent'; name: string; props: Partial<Omit<ComponentDef, 'root' | 'nodes'>> & { root?: string | TreeNode; nodes?: NodeMap | TreeNode[] } }
  | { op: 'removeComponent'; name: string; detach?: boolean }
  | { op: 'detachInstance'; screenId: string; nodeId: string }
  // —— Screen states (loading / empty / error… as patches over one tree) ——
  | { op: 'setScreenState'; screenId: string; state: ScreenState }
  | { op: 'removeScreenState'; screenId: string; name: string }

function fail(msg: string): never {
  throw new Error(msg)
}

function slotKey(slot?: ElementSlot): ElementSlot {
  return slot === 'landscapeElements' ? 'landscapeElements' : 'elements'
}

function assertScene(scene: Scene): Scene {
  if (!scene || scene.version !== 1 || !Array.isArray(scene.screens)) {
    throw new Error('Invalid scene document')
  }
  const normalized = normalizeScenePages(scene)
  if (!Array.isArray(normalized.pages) || normalized.pages.length === 0) {
    throw new Error('Scene must have at least one page')
  }
  const pageIds = new Set(normalized.pages.map((p) => p.id))
  if (!pageIds.has(normalized.activePageId)) {
    throw new Error(`activePageId not in pages: ${normalized.activePageId}`)
  }
  for (const s of normalized.screens) {
    if (!s.pageId || !pageIds.has(s.pageId)) {
      throw new Error(`Screen ${s.id} has invalid pageId: ${s.pageId}`)
    }
  }
  for (const s of normalized.screens) {
    if (s.root || s.nodes) validateTree(s.id, s.root ?? '', s.nodes ?? {})
  }
  const names = new Set<string>()
  for (const c of normalized.components ?? []) {
    if (names.has(c?.name)) throw new Error(`Duplicate component: ${c.name}`)
    names.add(c?.name)
    validateComponentDef(c, normalized.components ?? [])
  }
  const journeyIds = new Set<string>()
  for (const j of normalized.journeys ?? []) {
    if (!j || typeof j.id !== 'string' || !j.id) throw new Error('Journey without id')
    if (journeyIds.has(j.id)) throw new Error(`Duplicate journey id: ${j.id}`)
    journeyIds.add(j.id)
    if (!Array.isArray(j.steps)) throw new Error(`Journey ${j.id} steps must be an array`)
  }
  const seen = new Set<string>()
  for (const p of normalized.pages) {
    if (seen.has(p.id)) throw new Error(`Duplicate page id: ${p.id}`)
    seen.add(p.id)
  }
  return normalized
}

function resolvePlatforms(
  mutation: MutationPlatformContext,
  ctx?: MutationPlatformContext,
): { platform: TargetPlatform; platforms: TargetPlatform[] } {
  const platforms =
    mutation.platforms ??
    ctx?.platforms ??
    (['mobile'] as TargetPlatform[])
  const platform =
    mutation.platform ??
    ctx?.platform ??
    (platforms.includes('mobile') ? 'mobile' : platforms[0]!)
  return { platform, platforms }
}

function applyUpdateScreenProps(
  screen: MobileScreen,
  props: Partial<Omit<MobileScreen, 'id'>>,
  platform: TargetPlatform,
  platforms: TargetPlatform[],
): MobileScreen {
  const merged: MobileScreen = {
    ...normalizeScreen(screen, platforms),
    ...props,
    id: screen.id,
  }
  // If layouts explicitly provided, keep them and project
  if (props.layouts) {
    return projectScreen(merged, platform)
  }
  // Frame / element edits via top-level props → commit into active layout
  const layoutKeys = [
    'width',
    'height',
    'deviceId',
    'orientation',
    'statusBar',
    'homeIndicator',
    'elements',
    'landscapeElements',
  ] as const
  const touchesLayout = layoutKeys.some((k) => k in props)
  if (touchesLayout) {
    return syncScreenLayoutsFromProjection(merged, platform, platforms)
  }
  return projectScreen(merged, platform)
}

function onScreen(scene: Scene, screenId: string, fn: (s: MobileScreen) => MobileScreen): Scene {
  if (!scene.screens.some((s) => s.id === screenId)) {
    throw new Error(`Screen not found: ${screenId}`)
  }
  return { ...scene, screens: scene.screens.map((s) => (s.id === screenId ? fn(s) : s)) }
}

function slugId(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'journey'
  )
}

function uniqueJourneyId(scene: Scene, preferred: string): string {
  const used = new Set((scene.journeys ?? []).map((j) => j.id))
  let id = preferred
  let n = 2
  while (used.has(id)) id = `${preferred}-${n++}`
  return id
}

function checkSteps(scene: Scene, steps: unknown): string[] {
  if (!Array.isArray(steps) || !steps.every((s) => typeof s === 'string')) {
    throw new Error('journey steps must be an array of screen ids')
  }
  const missing = steps.filter((id) => !scene.screens.some((s) => s.id === id))
  if (missing.length) throw new Error(`journey steps reference unknown screens: ${missing.join(', ')}`)
  return steps as string[]
}

function uniquePageId(scene: Scene, preferred?: string): string {
  const used = new Set(scene.pages.map((p) => p.id))
  if (preferred && !used.has(preferred)) return preferred
  let n = scene.pages.length + 1
  let id = `page-${n}`
  while (used.has(id)) {
    n += 1
    id = `page-${n}`
  }
  return id
}

/** Drop state patches for nodes the tree no longer has (and states left empty). */
function pruneStates(s: MobileScreen): MobileScreen {
  if (!s.states?.length) return s
  const states = s.states
    .map((st) => ({ ...st, nodes: Object.fromEntries(Object.entries(st.nodes).filter(([id]) => s.nodes?.[id])) }))
    .filter((st) => Object.keys(st.nodes).length)
  const { states: _old, ...rest } = s
  return states.length ? { ...rest, states } : rest
}

/** A component definition with its tree flattened (inline children allowed, as in replaceTree). */
function buildComponent(input: Record<string, unknown>, all: ComponentDef[]): ComponentDef {
  const { root, nodes, ...rest } = input as { root?: string | TreeNode; nodes?: NodeMap | TreeNode[] } & Record<string, unknown>
  if (root === undefined) throw new Error('component root required (a node, with inline children)')
  const tree = replaceTree({ id: String(rest.name ?? 'component'), root: undefined as string | undefined, nodes: undefined as NodeMap | undefined }, root, nodes)
  const def = { ...rest, root: tree.root!, nodes: tree.nodes! } as ComponentDef
  for (const k of Object.keys(def) as (keyof ComponentDef)[]) if (def[k] === undefined || def[k] === null) delete def[k]
  validateComponentDef(def, all)
  return def
}

/** Instance nodes of component `name`: in screens and in other components. */
function instancesOf(scene: Scene, name: string): string[] {
  const out: string[] = []
  for (const s of scene.screens) {
    for (const n of Object.values(s.nodes ?? {})) if (n.component === 'Instance' && n.of === name) out.push(`${s.id}:${n.id}`)
  }
  for (const c of scene.components ?? []) {
    for (const n of Object.values(c.nodes)) if (n.component === 'Instance' && n.of === name) out.push(`${c.name}:${n.id}`)
  }
  return out
}

export function applyMutation(
  scene: Scene,
  mutation: SceneMutation,
  ctx?: MutationPlatformContext,
): Scene {
  const base = normalizeScenePages(scene)

  switch (mutation.op) {
    case 'replaceScene':
      return assertScene(mutation.scene)

    case 'addScreen': {
      if (base.screens.some((s) => s.id === mutation.screen.id)) {
        throw new Error(`Screen already exists: ${mutation.screen.id}`)
      }
      const { platform, platforms } = resolvePlatforms({}, ctx)
      const pageId =
        mutation.screen.pageId &&
        base.pages.some((p) => p.id === mutation.screen.pageId)
          ? mutation.screen.pageId
          : base.activePageId
      const screen = projectScreen(
        normalizeScreen({ ...mutation.screen, pageId }, platforms),
        platform,
      )
      const placed = placeNewScreen(screen, base.screens.filter((s) => s.pageId === pageId))
      return { ...base, screens: [...base.screens, placed] }
    }

    case 'updateScreen': {
      const { platform, platforms } = resolvePlatforms(mutation, ctx)
      if (
        mutation.props.pageId != null &&
        !base.pages.some((p) => p.id === mutation.props.pageId)
      ) {
        throw new Error(`Page not found: ${mutation.props.pageId}`)
      }
      const screens = base.screens.map((s) =>
        s.id === mutation.screenId
          ? applyUpdateScreenProps(s, mutation.props, platform, platforms)
          : s,
      )
      if (!screens.some((s) => s.id === mutation.screenId)) {
        throw new Error(`Screen not found: ${mutation.screenId}`)
      }
      return { ...base, screens }
    }

    case 'removeScreen': {
      // The screen leaves every journey too (undo restores both).
      const journeys = base.journeys?.map((j) =>
        j.steps.includes(mutation.screenId) ? { ...j, steps: j.steps.filter((id) => id !== mutation.screenId) } : j,
      )
      return {
        ...base,
        screens: base.screens.filter((s) => s.id !== mutation.screenId),
        ...(journeys ? { journeys } : {}),
      }
    }

    case 'addJourney': {
      const j = mutation.journey
      const name = typeof j.name === 'string' ? j.name.trim() : ''
      if (!name) throw new Error('journey name required')
      const id = uniqueJourneyId(base, j.id?.trim() || slugId(name))
      const journey: Journey = {
        id,
        name,
        ...(j.description ? { description: String(j.description) } : {}),
        steps: checkSteps(base, j.steps ?? []),
      }
      return { ...base, journeys: [...(base.journeys ?? []), journey] }
    }

    case 'updateJourney': {
      const list = base.journeys ?? []
      if (!list.some((j) => j.id === mutation.journeyId)) throw new Error(`Journey not found: ${mutation.journeyId}`)
      const { name, description, steps } = mutation.props
      if (name !== undefined && (typeof name !== 'string' || !name.trim())) throw new Error('journey name must be a non-empty string')
      const nextSteps = steps !== undefined ? checkSteps(base, steps) : undefined
      return {
        ...base,
        journeys: list.map((j) => {
          if (j.id !== mutation.journeyId) return j
          const next: Journey = { ...j }
          if (name !== undefined) next.name = name.trim()
          if (description !== undefined) {
            if (description) next.description = description
            else delete next.description
          }
          if (nextSteps) next.steps = nextSteps
          return next
        }),
      }
    }

    case 'removeJourney': {
      const list = base.journeys ?? []
      if (!list.some((j) => j.id === mutation.journeyId)) throw new Error(`Journey not found: ${mutation.journeyId}`)
      return { ...base, journeys: list.filter((j) => j.id !== mutation.journeyId) }
    }

    case 'reorderJourneys': {
      const list = base.journeys ?? []
      const ids = mutation.journeyIds
      if (!Array.isArray(ids) || ids.length !== list.length) {
        throw new Error('reorderJourneys must include every journey id exactly once')
      }
      const byId = new Map(list.map((j) => [j.id, j]))
      const seen = new Set<string>()
      const journeys = ids.map((id) => {
        if (seen.has(id)) throw new Error(`Duplicate journey id in reorder: ${id}`)
        const j = byId.get(id)
        if (!j) throw new Error(`Journey not found: ${id}`)
        seen.add(id)
        return j
      })
      return { ...base, journeys }
    }

    case 'addElement': {
      const { platform, platforms } = resolvePlatforms(mutation, ctx)
      let found = false
      const screens = base.screens.map((s) => {
        if (s.id !== mutation.screenId) return s
        found = true
        return addElementAcrossPlatforms(
          s,
          platforms,
          platform,
          mutation.element,
          slotKey(mutation.slot),
        )
      })
      if (!found) throw new Error(`Screen not found: ${mutation.screenId}`)
      return { ...base, screens }
    }

    case 'updateElement': {
      const { platform, platforms } = resolvePlatforms(mutation, ctx)
      let found = false
      const screens = base.screens.map((s) => {
        if (s.id !== mutation.screenId) return s
        found = true
        return updateElementAcrossPlatforms(
          s,
          platforms,
          platform,
          mutation.elementId,
          mutation.props,
          slotKey(mutation.slot),
        )
      })
      if (!found) {
        throw new Error(
          `Element not found: ${mutation.screenId}/${mutation.elementId}`,
        )
      }
      return { ...base, screens }
    }

    case 'removeElement': {
      const { platform, platforms } = resolvePlatforms(mutation, ctx)
      let found = false
      const screens = base.screens.map((s) => {
        if (s.id !== mutation.screenId) return s
        found = true
        return removeElementAcrossPlatforms(
          s,
          platforms,
          platform,
          mutation.elementId,
          slotKey(mutation.slot),
        )
      })
      if (!found) {
        throw new Error(
          `Element not found: ${mutation.screenId}/${mutation.elementId}`,
        )
      }
      return { ...base, screens }
    }

    case 'replaceTree':
      return onScreen(base, mutation.screenId, (s) => pruneStates(replaceTree(s, mutation.root, mutation.nodes)))
    case 'addNode':
      return onScreen(base, mutation.screenId, (s) =>
        addNode(s, mutation.parentId, mutation.node, mutation.index),
      )
    case 'updateNode':
      return onScreen(base, mutation.screenId, (s) => updateNode(s, mutation.nodeId, mutation.props))
    case 'moveNode':
      return onScreen(base, mutation.screenId, (s) =>
        moveNode(s, mutation.nodeId, mutation.parentId, mutation.index),
      )
    case 'removeNode':
      return onScreen(base, mutation.screenId, (s) => pruneStates(removeNode(s, mutation.nodeId)))

    case 'defineComponent': {
      const list = base.components ?? []
      const name = (mutation.component as { name?: unknown })?.name
      if (list.some((c) => c.name === name)) throw new Error(`Component already exists: ${String(name)} (use updateComponent)`)
      const def = buildComponent(mutation.component as Record<string, unknown>, list)
      return { ...base, components: [...list, def] }
    }
    case 'updateComponent': {
      const list = base.components ?? []
      const prev = list.find((c) => c.name === mutation.name) ?? fail(`Component not found: ${mutation.name}`)
      const p = mutation.props ?? {}
      // A new root replaces the whole tree (its nodes come inline or in props.nodes).
      const tree = p.root !== undefined ? { root: p.root, nodes: p.nodes } : { root: prev.root, nodes: prev.nodes }
      const merged: Record<string, unknown> = { ...prev, ...p, ...tree }
      for (const [k, v] of Object.entries(p)) if (v === null) delete merged[k]
      const def = buildComponent(merged, list.filter((c) => c !== prev))
      const renamed = def.name !== prev.name
      if (renamed && list.some((c) => c.name === def.name)) throw new Error(`Component already exists: ${def.name}`)
      const retarget = (nodes: NodeMap | undefined) =>
        nodes && renamed
          ? Object.fromEntries(Object.entries(nodes).map(([id, n]) => [id, n.component === 'Instance' && n.of === prev.name ? { ...n, of: def.name } : n]))
          : nodes
      return {
        ...base,
        components: list.map((c) => (c === prev ? def : { ...c, nodes: retarget(c.nodes)! })),
        screens: renamed ? base.screens.map((s) => (s.nodes ? { ...s, nodes: retarget(s.nodes) } : s)) : base.screens,
      }
    }
    case 'removeComponent': {
      const list = base.components ?? []
      if (!list.some((c) => c.name === mutation.name)) throw new Error(`Component not found: ${mutation.name}`)
      const used = instancesOf(base, mutation.name)
      if (used.length && !mutation.detach) {
        throw new Error(`${mutation.name} has ${used.length} instance(s) (${used.slice(0, 5).join(', ')}); pass detach: true to turn them into plain nodes first`)
      }
      let next: Scene = base
      for (const s of base.screens) {
        for (const n of Object.values(s.nodes ?? {})) {
          if (n.component === 'Instance' && n.of === mutation.name) {
            next = applyMutation(next, { op: 'detachInstance', screenId: s.id, nodeId: n.id }, ctx)
          }
        }
      }
      return { ...next, components: (next.components ?? []).filter((c) => c.name !== mutation.name) }
    }
    case 'setScreenState':
      return onScreen(base, mutation.screenId, (s) => {
        if (!s.root || !s.nodes) throw new Error(`Screen ${s.id} has no layout tree (use replaceTree first)`)
        validateScreenState(s.id, s.nodes, mutation.state)
        const { name, description, nodes } = mutation.state
        const state: ScreenState = { name, ...(description ? { description } : {}), nodes }
        const list = s.states ?? []
        const i = list.findIndex((x) => x.name === name)
        return { ...s, states: i < 0 ? [...list, state] : list.map((x, j) => (j === i ? state : x)) }
      })
    case 'removeScreenState':
      return onScreen(base, mutation.screenId, (s) => {
        if (!s.states?.some((x) => x.name === mutation.name)) throw new Error(`State not found on ${s.id}: ${mutation.name}`)
        const states = s.states.filter((x) => x.name !== mutation.name)
        const { states: _old, ...rest } = s
        return states.length ? { ...rest, states } : rest
      })
    case 'detachInstance':
      return onScreen(base, mutation.screenId, (s) => {
        if (!s.root || !s.nodes) throw new Error(`Screen ${s.id} has no layout tree`)
        return { ...s, nodes: detachInstance(s.root, s.nodes, mutation.nodeId, base.components ?? []) }
      })

    case 'addPage': {
      const id = uniquePageId(base, mutation.page.id)
      if (base.pages.some((p) => p.id === id)) {
        throw new Error(`Page already exists: ${id}`)
      }
      const name =
        typeof mutation.page.name === 'string' && mutation.page.name.trim()
          ? mutation.page.name.trim()
          : `Page ${base.pages.length + 1}`
      const page: ScenePage = { id, name }
      return {
        ...base,
        pages: [...base.pages, page],
        activePageId: id,
      }
    }

    case 'updatePage': {
      if (!base.pages.some((p) => p.id === mutation.pageId)) {
        throw new Error(`Page not found: ${mutation.pageId}`)
      }
      const name = mutation.props.name
      if (name !== undefined && (!name.trim() || typeof name !== 'string')) {
        throw new Error('Page name must be a non-empty string')
      }
      return {
        ...base,
        pages: base.pages.map((p) =>
          p.id === mutation.pageId
            ? { ...p, ...(name !== undefined ? { name: name.trim() } : {}) }
            : p,
        ),
      }
    }

    case 'removePage': {
      if (base.pages.length <= 1) {
        throw new Error('Cannot remove the last page')
      }
      const idx = base.pages.findIndex((p) => p.id === mutation.pageId)
      if (idx < 0) throw new Error(`Page not found: ${mutation.pageId}`)
      const pages = base.pages.filter((p) => p.id !== mutation.pageId)
      const screens = base.screens.filter((s) => s.pageId !== mutation.pageId)
      let activePageId = base.activePageId
      if (activePageId === mutation.pageId) {
        const neighbor = base.pages[idx + 1] ?? base.pages[idx - 1]
        activePageId = neighbor?.id ?? pages[0]?.id ?? DEFAULT_PAGE_ID
      }
      return { ...base, pages, screens, activePageId }
    }

    case 'reorderPages': {
      const ids = mutation.pageIds
      if (ids.length !== base.pages.length) {
        throw new Error('reorderPages must include every page id exactly once')
      }
      const byId = new Map(base.pages.map((p) => [p.id, p]))
      const pages: ScenePage[] = []
      const seen = new Set<string>()
      for (const id of ids) {
        if (seen.has(id)) throw new Error(`Duplicate page id in reorder: ${id}`)
        const page = byId.get(id)
        if (!page) throw new Error(`Page not found: ${id}`)
        seen.add(id)
        pages.push(page)
      }
      return { ...base, pages }
    }

    case 'setOrientation': {
      const { platform, platforms } = resolvePlatforms({}, ctx)
      if (mutation.orientation !== 'portrait' && mutation.orientation !== 'landscape') {
        throw new Error('orientation must be "portrait" or "landscape"')
      }
      if (platform !== 'mobile') {
        throw new Error(`setOrientation applies to mobile screens; the active platform is ${platform}`)
      }
      if (!base.screens.some((s) => s.id === mutation.screenId)) {
        throw new Error(`Screen not found: ${mutation.screenId}`)
      }
      const follow = applyOrientationToScreen(base, mutation.screenId, mutation.orientation, platform, platforms)
      return applyMutations(base, follow, ctx)
    }

    case 'setDevice': {
      const { platform, platforms } = resolvePlatforms({}, ctx)
      if (!DEVICE_PRESETS.some((d) => d.id === mutation.deviceId)) {
        throw new Error(
          `Unknown deviceId: ${mutation.deviceId}. Known: ${DEVICE_PRESETS.map((d) => d.id).join(', ')}`,
        )
      }
      const target = targetPlatformOf(getDevice(mutation.deviceId))
      if (target !== platform) {
        throw new Error(
          `${mutation.deviceId} is a ${target} device; the active platform is ${platform} (switch with POST /api/projects/platform)`,
        )
      }
      if (mutation.screenId) {
        if (!base.screens.some((s) => s.id === mutation.screenId)) {
          throw new Error(`Screen not found: ${mutation.screenId}`)
        }
        return applyMutations(base, applyDeviceToScreen(base, mutation.screenId, mutation.deviceId, platform, platforms), ctx)
      }
      // Whole page: resize one screen at a time so each reflow sees the previous one.
      return screensOnActivePage(base).reduce(
        (acc, s) => applyMutations(acc, applyDeviceToScreen(acc, s.id, mutation.deviceId, platform, platforms), ctx),
        base,
      )
    }

    case 'setActivePage': {
      if (!base.pages.some((p) => p.id === mutation.pageId)) {
        throw new Error(`Page not found: ${mutation.pageId}`)
      }
      return { ...base, activePageId: mutation.pageId }
    }

    default: {
      const _exhaustive: never = mutation
      throw new Error(`Unknown mutation: ${JSON.stringify(_exhaustive)}`)
    }
  }
}

export function applyMutations(
  scene: Scene,
  mutations: SceneMutation | SceneMutation[],
  ctx?: MutationPlatformContext,
): Scene {
  const list = Array.isArray(mutations) ? mutations : [mutations]
  return list.reduce((acc, m) => applyMutation(acc, m, ctx), scene)
}

/** Re-project every screen to `platform` (used when switching active platform). */
export function projectSceneToPlatform(
  scene: Scene,
  platform: TargetPlatform,
  platforms: TargetPlatform[],
): Scene {
  return {
    ...normalizeScenePages(scene),
    screens: scene.screens.map((s) => {
      const normalized = normalizeScreen(s, platforms)
      // Persist current top-level into whatever platform was previously projected
      // is handled by the switcher before calling this; here we only project.
      return projectScreen(normalized, platform)
    }),
  }
}

export function ensureLayoutsOnScreen(
  screen: MobileScreen,
  platforms: TargetPlatform[],
  platform: TargetPlatform,
): MobileScreen {
  return projectScreen(normalizeScreen(screen, platforms), platform)
}

export { setLayout }
