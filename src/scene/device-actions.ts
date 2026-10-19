import { frameForDevice, getDevice } from './devices'
import { reflowScreensHorizontally } from './layout'
import type { SceneMutation } from './mutations'
import { resolveDeviceId } from './orientation-layout'
import { scaleElements } from './scale-layout'
import {
  screenOrientation,
  type MobileScreen,
  type Scene,
  type ScreenOrientation,
} from './types'

function mutationsAfterReflow(
  scene: Scene,
  nextScreens: MobileScreen[],
): SceneMutation[] {
  const laidOut = reflowScreensHorizontally(nextScreens)
  return laidOut.flatMap((s) => {
    const prev = scene.screens.find((p) => p.id === s.id)
    if (!prev) return []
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
    ]
    for (const key of keys) {
      if (s[key] !== prev[key]) {
        ;(props as Record<string, unknown>)[key] = s[key]
      }
    }
    if (Object.keys(props).length === 0) return []
    return [{ op: 'updateScreen' as const, screenId: s.id, props }]
  })
}

function scaleScreenToDevice(
  screen: MobileScreen,
  nextDeviceId: string,
): MobileScreen {
  const fromId = resolveDeviceId(screen)
  if (fromId === nextDeviceId) {
    return { ...screen, deviceId: nextDeviceId }
  }
  const from = getDevice(fromId)
  const to = getDevice(nextDeviceId)
  const fromPortrait = { width: from.width, height: from.height }
  const toPortrait = { width: to.width, height: to.height }
  const fromLandscape = { width: from.height, height: from.width }
  const toLandscape = { width: to.height, height: to.width }
  const orient = screenOrientation(screen)
  const frame = frameForDevice(nextDeviceId, orient)
  return {
    ...screen,
    deviceId: nextDeviceId,
    width: frame.width,
    height: frame.height,
    elements: scaleElements(screen.elements, fromPortrait, toPortrait),
    landscapeElements: screen.landscapeElements
      ? scaleElements(screen.landscapeElements, fromLandscape, toLandscape)
      : screen.landscapeElements,
  }
}

/** Change device size for one screen (keeps its orientation). */
export function applyDeviceToScreen(
  scene: Scene,
  screenId: string,
  nextDeviceId: string,
): SceneMutation[] {
  const resized = scene.screens.map((s) =>
    s.id === screenId ? scaleScreenToDevice(s, nextDeviceId) : s,
  )
  return mutationsAfterReflow(scene, resized)
}

/** Flip orientation for one screen using its current device preset. */
export function applyOrientationToScreen(
  scene: Scene,
  screenId: string,
  next: ScreenOrientation,
): SceneMutation[] {
  const resized = scene.screens.map((s) => {
    if (s.id !== screenId) return s
    if (screenOrientation(s) === next) return s
    const deviceId = resolveDeviceId(s)
    const frame = frameForDevice(deviceId, next)
    return {
      ...s,
      deviceId,
      orientation: next,
      width: frame.width,
      height: frame.height,
    }
  })
  return mutationsAfterReflow(scene, resized)
}

/** Change device size for every screen in the project. */
export function applyDeviceToAllScreens(
  scene: Scene,
  nextDeviceId: string,
): SceneMutation[] {
  const resized = scene.screens.map((s) =>
    scaleScreenToDevice(s, nextDeviceId),
  )
  return mutationsAfterReflow(scene, resized)
}

/** Dominant device id across screens (for the global picker). */
export function sceneDeviceId(scene: Scene, fallback: string): string {
  if (scene.screens.length === 0) return fallback
  const counts = new Map<string, number>()
  for (const s of scene.screens) {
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
  if (scene.screens.length <= 1) return false
  const first = resolveDeviceId(scene.screens[0]!)
  return scene.screens.some((s) => resolveDeviceId(s) !== first)
}
