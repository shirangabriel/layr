import {
  deviceHasHomeIndicator,
  deviceShowsStatusBar,
  getDevice,
  inferDeviceId,
  targetPlatformOf,
} from './devices.ts'
import type { MobileScreen, UIElement } from './types.ts'

/**
 * Fallback landscape layout: keep a readable content column centered
 * in the wide frame (do not stretch portrait layouts edge-to-edge).
 */
export function deriveLandscapeElements(
  elements: UIElement[],
  portraitWidth: number,
  landscapeWidth: number,
): UIElement[] {
  const colW = Math.min(400, landscapeWidth - 64)
  const offsetX = Math.round((landscapeWidth - colW) / 2)
  const scaleX = colW / portraitWidth

  return elements.map((el): UIElement => {
    const x = Math.round(offsetX + el.x * scaleX)
    if (el.type === 'icon') return { ...el, x }
    if ('width' in el && typeof el.width === 'number') {
      return { ...el, x, width: Math.round(el.width * scaleX) }
    }
    return { ...el, x }
  })
}

export function screenShowsStatusBar(
  screen: Pick<MobileScreen, 'statusBar' | 'deviceId' | 'width' | 'height'>,
): boolean {
  if (screen.statusBar === false) return false
  if (screen.statusBar === true) return true
  return deviceShowsStatusBar(
    screen.deviceId ?? inferDeviceId(screen.width, screen.height),
  )
}

export function screenShowsHomeIndicator(
  screen: Pick<
    MobileScreen,
    'homeIndicator' | 'deviceId' | 'width' | 'height' | 'orientation'
  >,
): boolean {
  if (screen.homeIndicator === false) return false
  const deviceId =
    screen.deviceId ??
    inferDeviceId(screen.width, screen.height, screen.orientation)
  const device = getDevice(deviceId)
  if (targetPlatformOf(device) !== 'mobile') return false
  return deviceHasHomeIndicator(deviceId)
}

export function resolveDeviceId(screen: MobileScreen): string {
  if (screen.deviceId) return getDevice(screen.deviceId).id
  return inferDeviceId(screen.width, screen.height, screen.orientation)
}

/** Elements to render for the screen’s current orientation. */
export function elementsForOrientation(screen: MobileScreen): UIElement[] {
  const device = getDevice(resolveDeviceId(screen))
  if (targetPlatformOf(device) !== 'mobile') {
    return screen.elements
  }
  const orientation =
    screen.orientation ??
    (screen.width >= screen.height ? 'landscape' : 'portrait')
  if (orientation !== 'landscape') return screen.elements
  if (screen.landscapeElements && screen.landscapeElements.length > 0) {
    return screen.landscapeElements
  }
  return deriveLandscapeElements(screen.elements, device.width, screen.width)
}
