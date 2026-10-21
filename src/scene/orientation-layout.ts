import {
  deviceHasHomeIndicator,
  getDevice,
  inferDeviceId,
} from './devices'
import type { MobileScreen, UIElement } from './types'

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

export function screenShowsStatusBar(screen: Pick<MobileScreen, 'statusBar'>): boolean {
  return screen.statusBar !== false
}

export function screenShowsHomeIndicator(
  screen: Pick<MobileScreen, 'homeIndicator' | 'deviceId' | 'width' | 'height' | 'orientation'>,
): boolean {
  if (screen.homeIndicator === false) return false
  const deviceId =
    screen.deviceId ??
    inferDeviceId(screen.width, screen.height, screen.orientation)
  return deviceHasHomeIndicator(deviceId)
}

export function resolveDeviceId(screen: MobileScreen): string {
  if (screen.deviceId) return getDevice(screen.deviceId).id
  return inferDeviceId(screen.width, screen.height, screen.orientation)
}

/** Elements to render for the screen’s current orientation. */
export function elementsForOrientation(screen: MobileScreen): UIElement[] {
  const orientation =
    screen.orientation ??
    (screen.width >= screen.height ? 'landscape' : 'portrait')
  if (orientation !== 'landscape') return screen.elements
  if (screen.landscapeElements && screen.landscapeElements.length > 0) {
    return screen.landscapeElements
  }
  const device = getDevice(resolveDeviceId(screen))
  return deriveLandscapeElements(screen.elements, device.width, screen.width)
}
