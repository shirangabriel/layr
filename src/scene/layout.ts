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

/**
 * Keep a page's grid when frames change size (device preset, orientation). Rows are grouped by
 * the old positions; in each row a screen moves right by how much the screens to its left grew,
 * and every row moves down by how much the bottom of the rows above it moved. Authored gaps stay
 * as they were, so resizing A → B → A gives back the original positions.
 * `before` holds the screens as they were (matched by id); screens without one keep their place.
 */
export function reflowForResize(before: MobileScreen[], after: MobileScreen[]): MobileScreen[] {
  const prevById = new Map(before.map((s) => [s.id, s]))
  const moved = new Map<string, { x: number; y: number }>()
  for (const pageId of new Set(after.map((s) => s.pageId))) {
    const pairs = after
      .filter((s) => s.pageId === pageId && prevById.has(s.id))
      .map((s) => ({ prev: prevById.get(s.id)!, next: s }))
      .sort((a, b) => a.prev.y - b.prev.y || a.prev.x - b.prev.x)
    const rows: (typeof pairs)[] = []
    for (const p of pairs) {
      const row = rows.find((r) => Math.abs(r[0]!.prev.y - p.prev.y) <= ROW_Y_TOLERANCE)
      if (row) row.push(p)
      else rows.push([p])
    }
    let dy = 0
    for (const row of rows) {
      let dx = 0
      for (const { prev, next } of row.sort((a, b) => a.prev.x - b.prev.x)) {
        moved.set(next.id, { x: prev.x + dx, y: prev.y + dy })
        dx += next.width - prev.width
      }
      // How far the bottom of this row moved (each screen keeps its own y within the row).
      const bottomBefore = Math.max(...row.map((p) => p.prev.y + p.prev.height))
      const bottomAfter = Math.max(...row.map((p) => p.prev.y + p.next.height))
      dy += bottomAfter - bottomBefore
    }
  }
  return after.map((s) => {
    const m = moved.get(s.id)
    return m && (m.x !== s.x || m.y !== s.y) ? { ...s, ...m } : s
  })
}

/** Room a screen takes on the canvas as drawn: a full-length frame, plus inline states. */
export type ScreenExtent = { width: number; height: number }

/**
 * Display-only reflow for screens drawn bigger than their stored frame (full-length screens,
 * inline states). Rows keep their order: a wider screen pushes the rest of its row right, and a
 * taller row pushes every row below it down. Stored coordinates are untouched; this returns
 * moved copies. Screens are grouped per page.
 */
export function reflowForExtents(
  screens: MobileScreen[],
  extentOf: (s: MobileScreen) => ScreenExtent | undefined,
): MobileScreen[] {
  const moved = new Map<string, { x: number; y: number }>()
  const pages = new Set(screens.map((s) => s.pageId))
  for (const pageId of pages) {
    const byY = screens.filter((s) => s.pageId === pageId).sort((a, b) => a.y - b.y || a.x - b.x)
    const rows: MobileScreen[][] = []
    for (const s of byY) {
      const row = rows.find((r) => Math.abs(r[0]!.y - s.y) <= ROW_Y_TOLERANCE)
      if (row) row.push(s)
      else rows.push([s])
    }
    let dy = 0
    for (const row of rows) {
      let dx = 0
      let extraH = 0
      for (const s of row.sort((a, b) => a.x - b.x)) {
        const e = extentOf(s)
        moved.set(s.id, { x: s.x + dx, y: s.y + dy })
        dx += Math.max(0, (e?.width ?? s.width) - s.width)
        extraH = Math.max(extraH, (e?.height ?? s.height) - s.height)
      }
      dy += extraH
    }
  }
  return screens.map((s) => {
    const m = moved.get(s.id)
    return m && (m.x !== s.x || m.y !== s.y) ? { ...s, ...m } : s
  })
}
