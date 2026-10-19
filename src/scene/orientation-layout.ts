import {
  frameForOrientation,
  MOBILE_FRAME,
  type MobileScreen,
  type UIElement,
} from './types'

/**
 * Fallback landscape layout: keep a readable content column centered
 * in the wide frame (do not stretch portrait layouts edge-to-edge).
 */
export function deriveLandscapeElements(
  elements: UIElement[],
  portraitWidth = MOBILE_FRAME.width,
  landscapeWidth = frameForOrientation('landscape').width,
): UIElement[] {
  const colW = Math.min(400, landscapeWidth - 64)
  const offsetX = Math.round((landscapeWidth - colW) / 2)
  const scaleX = colW / portraitWidth

  return elements.map((el) => {
    const next = { ...el, x: Math.round(offsetX + el.x * scaleX) }
    if ('width' in el && typeof el.width === 'number') {
      next.width = Math.round(el.width * scaleX)
    }
    return next
  })
}

export function screenShowsStatusBar(screen: Pick<MobileScreen, 'statusBar'>): boolean {
  return screen.statusBar !== false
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
  return deriveLandscapeElements(
    screen.elements,
    MOBILE_FRAME.width,
    screen.width,
  )
}
