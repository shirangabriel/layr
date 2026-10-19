import type { MobileScreen } from './types'

/** Horizontal gap between screen frames (world units). */
export const SCREEN_GAP = 50

/**
 * Lay screens left-to-right in their current x-order, keeping a constant gap.
 * Y positions are preserved.
 */
export function reflowScreensHorizontally(
  screens: MobileScreen[],
  gap: number = SCREEN_GAP,
): MobileScreen[] {
  if (screens.length === 0) return screens

  const order = [...screens].sort(
    (a, b) => a.x - b.x || a.y - b.y || a.id.localeCompare(b.id),
  )
  const startX = order[0]!.x
  const xById = new Map<string, number>()
  let cursor = startX

  for (const screen of order) {
    xById.set(screen.id, cursor)
    cursor += screen.width + gap
  }

  return screens.map((screen) => ({
    ...screen,
    x: xById.get(screen.id) ?? screen.x,
  }))
}
