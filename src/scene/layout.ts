import type { MobileScreen } from './types.ts'

/** Horizontal gap between screen frames (world units). */
export const SCREEN_GAP = 50

/** Screens within this Y delta are treated as one horizontal row. */
export const ROW_Y_TOLERANCE = 48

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

/** Reflow screens that sit on the same row as `anchorId`. */
export function reflowRow(
  screens: MobileScreen[],
  anchorId: string,
): MobileScreen[] {
  const anchor = screens.find((s) => s.id === anchorId)
  if (!anchor) return screens
  return reflowRowAtY(screens, anchor.y)
}

/** Reflow every screen whose y is near `rowY`. */
export function reflowRowAtY(
  screens: MobileScreen[],
  rowY: number,
): MobileScreen[] {
  const inRow = screens.filter(
    (s) => Math.abs(s.y - rowY) <= ROW_Y_TOLERANCE,
  )
  if (inRow.length === 0) return screens

  const laid = reflowScreensHorizontally(
    inRow.map((s) => ({ ...s, y: rowY })),
  )
  const byId = new Map(laid.map((s) => [s.id, s]))
  return screens.map((s) => byId.get(s.id) ?? s)
}

/**
 * Re-space every row on every page (keeping order and row membership).
 * Used after a platform switch, when frame widths change (e.g. 390 → 1440)
 * but canvas x positions are shared across platforms.
 */
export function reflowAllRows(screens: MobileScreen[]): MobileScreen[] {
  let out = screens
  const pages = new Set(screens.map((s) => s.pageId))
  for (const pageId of pages) {
    const rowYs: number[] = []
    for (const s of [...out].filter((x) => x.pageId === pageId).sort((a, b) => a.y - b.y)) {
      if (!rowYs.some((y) => Math.abs(y - s.y) <= ROW_Y_TOLERANCE)) rowYs.push(s.y)
    }
    for (const y of rowYs) {
      const onPage = out.filter((s) => s.pageId === pageId)
      const others = out.filter((s) => s.pageId !== pageId)
      const laid = reflowRowAtY(onPage, y)
      out = [...others, ...laid]
    }
  }
  // Preserve original screen order in the document.
  const byId = new Map(out.map((s) => [s.id, s]))
  return screens.map((s) => byId.get(s.id) ?? s)
}
