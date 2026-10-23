import type { TargetPlatform } from '../projects/types.ts'
import {
  addElementAcrossPlatforms,
  normalizeScreen,
  projectScreen,
  removeElementAcrossPlatforms,
  setLayout,
  syncScreenLayoutsFromProjection,
  updateElementAcrossPlatforms,
} from './platform-layout.ts'
import type { MobileScreen, Scene, UIElement } from './types.ts'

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

function slotKey(slot?: ElementSlot): ElementSlot {
  return slot === 'landscapeElements' ? 'landscapeElements' : 'elements'
}

function assertScene(scene: Scene): Scene {
  if (!scene || scene.version !== 1 || !Array.isArray(scene.screens)) {
    throw new Error('Invalid scene document')
  }
  return scene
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

export function applyMutation(
  scene: Scene,
  mutation: SceneMutation,
  ctx?: MutationPlatformContext,
): Scene {
  switch (mutation.op) {
    case 'replaceScene':
      return assertScene(mutation.scene)

    case 'addScreen': {
      if (scene.screens.some((s) => s.id === mutation.screen.id)) {
        throw new Error(`Screen already exists: ${mutation.screen.id}`)
      }
      const { platform, platforms } = resolvePlatforms({}, ctx)
      const screen = projectScreen(
        normalizeScreen(mutation.screen, platforms),
        platform,
      )
      return { ...scene, screens: [...scene.screens, screen] }
    }

    case 'updateScreen': {
      const { platform, platforms } = resolvePlatforms(mutation, ctx)
      const screens = scene.screens.map((s) =>
        s.id === mutation.screenId
          ? applyUpdateScreenProps(s, mutation.props, platform, platforms)
          : s,
      )
      if (!screens.some((s) => s.id === mutation.screenId)) {
        throw new Error(`Screen not found: ${mutation.screenId}`)
      }
      return { ...scene, screens }
    }

    case 'removeScreen':
      return {
        ...scene,
        screens: scene.screens.filter((s) => s.id !== mutation.screenId),
      }

    case 'addElement': {
      const { platform, platforms } = resolvePlatforms(mutation, ctx)
      let found = false
      const screens = scene.screens.map((s) => {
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
      return { ...scene, screens }
    }

    case 'updateElement': {
      const { platform, platforms } = resolvePlatforms(mutation, ctx)
      let found = false
      const screens = scene.screens.map((s) => {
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
      return { ...scene, screens }
    }

    case 'removeElement': {
      const { platform, platforms } = resolvePlatforms(mutation, ctx)
      let found = false
      const screens = scene.screens.map((s) => {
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
      return { ...scene, screens }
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
    ...scene,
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
