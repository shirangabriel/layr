/**
 * "Arrange by journey" canvas view: one row per journey, in `scene.journeys` order, with its
 * steps left to right. Display-only, like full length and inline states: stored screen
 * coordinates are untouched; this returns where each screen is drawn.
 *
 * A screen is drawn once, in the row of the first journey that uses it. Later rows (and a
 * repeated step in the same journey) get a reference card pointing at it, and so do steps on
 * another page when only one page is shown. Screens in no journey form a last row.
 */
import type { ScreenExtent } from './layout.ts'
import { SCREEN_GAP } from './layout.ts'
import { SECTION_GAP, SECTION_LABEL_SPACE, SECTION_PAD, SECTION_TITLE_H } from './sections.ts'
import type { Journey, MobileScreen, ScenePage } from './types.ts'

/** Size of a reference card. */
export const REF_W = 220
export const REF_H = 132

export interface JourneyRef {
  screenId: string
  /** 1-based step number in this row's journey. */
  step: number
  /** `repeat`: drawn in an earlier row; `same-row`: earlier in this row; `other-page`: not on the shown page. */
  kind: 'repeat' | 'same-row' | 'other-page'
  /** Where the screen is: the journey row it's drawn in, or its page. */
  where: string
  x: number
  y: number
  width: number
  height: number
}

export interface JourneyRow {
  key: string
  /** null for the "Not in a journey" row. */
  journeyId: string | null
  title: string
  /** Screens drawn in this row and references, in step order. */
  count: number
  refs: JourneyRef[]
  /** Panel rect in world coordinates. */
  x: number
  y: number
  width: number
  height: number
}

export interface JourneyArrangement {
  positions: Map<string, { x: number; y: number }>
  rows: JourneyRow[]
}

export interface ArrangeOptions {
  originX?: number
  originY?: number
  /** Room each screen takes as drawn (full length, inline states); default its frame. */
  extentOf?: (s: MobileScreen) => ScreenExtent | undefined
  /** Every screen of the project, to name the page of a step that isn't shown. */
  allScreens?: MobileScreen[]
  pages?: ScenePage[]
}

export function arrangeByJourney(
  screens: MobileScreen[],
  journeys: Journey[],
  { originX = 80, originY = 80, extentOf, allScreens = screens, pages = [] }: ArrangeOptions = {},
): JourneyArrangement {
  const shown = new Map(screens.map((s) => [s.id, s]))
  const known = new Map(allScreens.map((s) => [s.id, s]))
  const w = (s: MobileScreen) => extentOf?.(s)?.width ?? s.width
  const h = (s: MobileScreen) => extentOf?.(s)?.height ?? s.height
  const pageName = (id: string) => pages.find((p) => p.id === id)?.name ?? id

  const positions = new Map<string, { x: number; y: number }>()
  /** Which row title a placed screen sits in. */
  const placedIn = new Map<string, string>()
  const rows: JourneyRow[] = []
  let cursor = originY

  type Cell = { screen: MobileScreen } | { ref: Omit<JourneyRef, 'x' | 'y' | 'width' | 'height'> }
  const layRow = (key: string, journeyId: string | null, title: string, cells: Cell[]) => {
    if (!cells.length) return
    const top = cursor + SECTION_TITLE_H + SECTION_LABEL_SPACE
    let x = originX
    let maxH = 0
    const refs: JourneyRef[] = []
    for (const cell of cells) {
      if ('screen' in cell) {
        positions.set(cell.screen.id, { x, y: top })
        placedIn.set(cell.screen.id, title)
        x += w(cell.screen) + SCREEN_GAP
        maxH = Math.max(maxH, h(cell.screen))
      } else {
        refs.push({ ...cell.ref, x, y: top, width: REF_W, height: REF_H })
        x += REF_W + SCREEN_GAP
        maxH = Math.max(maxH, REF_H)
      }
    }
    const width = x - SCREEN_GAP - originX
    const row: JourneyRow = {
      key,
      journeyId,
      title,
      count: cells.length,
      refs,
      x: originX - SECTION_PAD,
      y: cursor,
      width: width + SECTION_PAD * 2,
      height: SECTION_TITLE_H + SECTION_LABEL_SPACE + maxH + SECTION_PAD,
    }
    rows.push(row)
    cursor += row.height + SECTION_GAP
  }

  for (const j of journeys) {
    const cells: Cell[] = []
    j.steps.forEach((id, i) => {
      const screen = shown.get(id)
      if (screen && !positions.has(id) && !cells.some((c) => 'screen' in c && c.screen.id === id)) {
        cells.push({ screen })
      } else if (screen) {
        const earlier = cells.some((c) => 'screen' in c && c.screen.id === id)
        cells.push({ ref: { screenId: id, step: i + 1, kind: earlier ? 'same-row' : 'repeat', where: earlier ? j.name : (placedIn.get(id) ?? '') } })
      } else if (known.has(id)) {
        cells.push({ ref: { screenId: id, step: i + 1, kind: 'other-page', where: pageName(known.get(id)!.pageId) } })
      }
    })
    // Only steps on other pages: nothing of this journey is on the shown page, so skip the row.
    if (cells.some((c) => 'screen' in c || c.ref.kind !== 'other-page')) layRow(j.id, j.id, j.name, cells)
  }

  const pageIndex = new Map(pages.map((p, i) => [p.id, i]))
  const rest = screens
    .filter((s) => !positions.has(s.id))
    .sort((a, b) => (pageIndex.get(a.pageId) ?? 0) - (pageIndex.get(b.pageId) ?? 0) || a.y - b.y || a.x - b.x)
  layRow('__none__', null, journeys.length ? 'Not in a journey' : 'Screens', rest.map((screen) => ({ screen })))

  return { positions, rows }
}
