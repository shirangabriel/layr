import type { TargetPlatform } from '../projects/types.ts'
import { frameForDevice, getDevice, targetPlatformOf } from './devices.ts'
import { reflowForResize } from './layout.ts'
import type { SceneMutation } from './mutations.ts'
import { resolveDeviceId } from './orientation-layout.ts'
import {
  normalizeScreen,
  projectScreen,
  setLayout,
  syncScreenLayoutsFromProjection,
} from './platform-layout.ts'
import { scaleElements } from './scale-layout.ts'
import {
  screenOrientation,
  screensOnActivePage,
  type MobileScreen,
  type PlatformLayout,
  type Scene,
  type ScreenOrientation,
} from './types.ts'

function mutationsAfterReflow(
  scene: Scene,
  nextScreens: MobileScreen[],
  platform: TargetPlatform,
  platforms: TargetPlatform[],
): SceneMutation[] {
  // Keep the page's rows and gaps; only make room for (or close up after) the frames that changed size.
  const laidOut = reflowForResize(scene.screens, nextScreens)
  return laidOut.flatMap((s) => {
    const prev = scene.screens.find((p) => p.id === s.id)
    if (!prev) return []
    const committed = syncScreenLayoutsFromProjection(s, platform, platforms)
    const props: Partial<MobileScreen> = {}
    const keys: (keyof MobileScreen)[] = [
      'x',
      'y',
      'width',
      'height',
      'orientation',
      'deviceId',
      'elements',
      'landscapeElements',
      'statusBar',
      'homeIndicator',
      'background',
      'name',
      'layouts',
    ]
    for (const key of keys) {
      if (committed[key] !== prev[key]) {
        ;(props as Record<string, unknown>)[key] = committed[key]
      }
    }
    if (Object.keys(props).length === 0) return []
    return [
      {
        op: 'updateScreen' as const,
        screenId: s.id,
        props,
        platform,
        platforms,
      },
    ]
  })
}

function scaleLayoutToDevice(
  layout: PlatformLayout,
  nextDeviceId: string,
  platform: TargetPlatform,
): PlatformLayout {
  const fromId = layout.deviceId
  if (fromId === nextDeviceId) {
    // Same device: keep the frame, but repair one saved without a size.
    if (layout.width > 0 && layout.height > 0) return { ...layout, deviceId: nextDeviceId }
    const orient = platform === 'mobile' ? (layout.orientation ?? 'portrait') : 'portrait'
    return { ...layout, deviceId: nextDeviceId, ...frameForDevice(nextDeviceId, orient) }
  }
  const from = getDevice(fromId)
  const to = getDevice(nextDeviceId)
  const fromPortrait = { width: from.width, height: from.height }
  const toPortrait = { width: to.width, height: to.height }
  const fromLandscape = { width: from.height, height: from.width }
  const toLandscape = { width: to.height, height: to.width }
  const orient =
    platform === 'mobile' ? (layout.orientation ?? 'portrait') : 'portrait'
  const frame = frameForDevice(nextDeviceId, orient)
  return {
    ...layout,
    deviceId: nextDeviceId,
    width: frame.width,
    height: frame.height,
    elements: scaleElements(layout.elements, fromPortrait, toPortrait),
    landscapeElements: layout.landscapeElements
      ? scaleElements(layout.landscapeElements, fromLandscape, toLandscape)
      : layout.landscapeElements,
  }
}

function scaleScreenToDevice(
  screen: MobileScreen,
  nextDeviceId: string,
  platform: TargetPlatform,
  platforms: TargetPlatform[],
): MobileScreen {
  const normalized = normalizeScreen(screen, platforms)
  const layout = normalized.layouts?.[platform]
  if (!layout) {
    return projectScreen(normalized, platform)
  }
  const nextLayout = scaleLayoutToDevice(layout, nextDeviceId, platform)
  return projectScreen(setLayout(normalized, platform, nextLayout), platform)
}

/** Change device size for one screen (keeps its orientation). */
export function applyDeviceToScreen(
  scene: Scene,
  screenId: string,
  nextDeviceId: string,
  platform: TargetPlatform = 'mobile',
  platforms: TargetPlatform[] = ['mobile'],
): SceneMutation[] {
  const target = targetPlatformOf(getDevice(nextDeviceId))
  if (target !== platform) {
    // Ignore mismatched presets (e.g. phone size while viewing web)
    return []
  }
  const targetScreen = scene.screens.find((s) => s.id === screenId)
  if (!targetScreen) return []
  const pageId = targetScreen.pageId
  const pageScreens = scene.screens
    .filter((s) => s.pageId === pageId)
    .map((s) =>
      s.id === screenId
        ? scaleScreenToDevice(s, nextDeviceId, platform, platforms)
        : s,
    )
  return mutationsAfterReflow(scene, pageScreens, platform, platforms)
}

/** Flip orientation for one screen using its current device preset (mobile only). */
export function applyOrientationToScreen(
  scene: Scene,
  screenId: string,
  next: ScreenOrientation,
  platform: TargetPlatform = 'mobile',
  platforms: TargetPlatform[] = ['mobile'],
): SceneMutation[] {
  if (platform !== 'mobile') return []
  const targetScreen = scene.screens.find((s) => s.id === screenId)
  if (!targetScreen) return []
  const pageId = targetScreen.pageId
  const pageScreens = scene.screens
    .filter((s) => s.pageId === pageId)
    .map((s) => {
      if (s.id !== screenId) return s
      const normalized = normalizeScreen(s, platforms)
      if (screenOrientation(normalized) === next) return s
      const deviceId = resolveDeviceId(normalized)
      const frame = frameForDevice(deviceId, next)
      const layout = normalized.layouts?.mobile
      if (!layout) return s
      const nextLayout: PlatformLayout = {
        ...layout,
        deviceId,
        orientation: next,
        width: frame.width,
        height: frame.height,
      }
      return projectScreen(setLayout(normalized, 'mobile', nextLayout), 'mobile')
    })
  return mutationsAfterReflow(scene, pageScreens, platform, platforms)
}

/** Change device size for every screen on the active page (active platform only). */
export function applyDeviceToAllScreens(
  scene: Scene,
  nextDeviceId: string,
  platform: TargetPlatform = 'mobile',
  platforms: TargetPlatform[] = ['mobile'],
): SceneMutation[] {
  const target = targetPlatformOf(getDevice(nextDeviceId))
  if (target !== platform) return []
  const pageScreens = screensOnActivePage(scene).map((s) =>
    scaleScreenToDevice(s, nextDeviceId, platform, platforms),
  )
  // Reflow only the active page so other pages' positions stay put.
  return mutationsAfterReflow(scene, pageScreens, platform, platforms)
}

/** Dominant device id across screens on the active page (for the global picker). */
export function sceneDeviceId(scene: Scene, fallback: string): string {
  const screens = screensOnActivePage(scene)
  if (screens.length === 0) return fallback
  const counts = new Map<string, number>()
  for (const s of screens) {
    const id = resolveDeviceId(s)
    counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  let best = fallback
  let bestN = -1
  for (const [id, n] of counts) {
    if (n > bestN) {
      best = id
      bestN = n
    }
  }
  return best
}

export function sceneHasMixedDevices(scene: Scene): boolean {
  const screens = screensOnActivePage(scene)
  if (screens.length <= 1) return false
  const first = resolveDeviceId(screens[0]!)
  return screens.some((s) => resolveDeviceId(s) !== first)
}
