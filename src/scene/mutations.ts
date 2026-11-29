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
import type { MobileScreen, Scene, ScenePage, ScreenOrientation, UIElement } from './types.ts'
import { screensOnActivePage } from './types.ts'
import { applyDeviceToScreen, applyOrientationToScreen } from './device-actions.ts'
import { DEVICE_PRESETS, getDevice, targetPlatformOf } from './devices.ts'
import { addNode, moveNode, removeNode, replaceTree, updateNode, validateTree } from './tree/ops.ts'
import type { NodeMap, TreeNode } from './tree/types.ts'
import { DEFAULT_PAGE_ID } from './types.ts'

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
  | { op: 'setActivePage'; pageId: string }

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
      return { ...base, screens: [...base.screens, screen] }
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

    case 'removeScreen':
      return {
        ...base,
        screens: base.screens.filter((s) => s.id !== mutation.screenId),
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
      return onScreen(base, mutation.screenId, (s) => replaceTree(s, mutation.root, mutation.nodes))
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
      return onScreen(base, mutation.screenId, (s) => removeNode(s, mutation.nodeId))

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
