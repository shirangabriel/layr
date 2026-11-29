/**
 * "All pages" canvas view: every page becomes a titled section, stacked
 * vertically. Display-only: stored screen coordinates are per page and stay
 * untouched; each section just gets a vertical offset (`dy`) at render time.
 */
import type { MobileScreen, Scene, ScenePage } from './types.ts'

/** Inner padding of a section panel. */
export const SECTION_PAD = 48
/** Height reserved for the section title. */
export const SECTION_TITLE_H = 56
/** Room above screens for their name label and selection toolbar. */
export const SECTION_LABEL_SPACE = 80
/** Vertical gap between sections. */
export const SECTION_GAP = 96
/** Size of the placeholder area for an empty page. */
const EMPTY_W = 390
const EMPTY_H = 160

export interface CanvasSection {
  page: ScenePage
  screens: MobileScreen[]
  /** Vertical offset applied to this page's screens. */
  dy: number
  /** Panel rect in world coordinates. */
  x: number
  y: number
  width: number
  height: number
  /** Where the empty-page placeholder sits (when `screens` is empty). */
  empty?: { x: number; y: number; width: number; height: number }
}

export function computeSections(scene: Scene, originX = 80, originY = 80): CanvasSection[] {
  const out: CanvasSection[] = []
  let cursor = originY
  for (const page of scene.pages) {
    const screens = scene.screens.filter((s) => s.pageId === page.id)
    let minX = originX
    let minY = 0
    let maxX = originX + EMPTY_W
    let maxY = EMPTY_H
    if (screens.length) {
      minX = Math.min(...screens.map((s) => s.x))
      minY = Math.min(...screens.map((s) => s.y))
      maxX = Math.max(...screens.map((s) => s.x + s.width))
      maxY = Math.max(...screens.map((s) => s.y + s.height))
    }
    const contentTop = cursor + SECTION_TITLE_H + SECTION_LABEL_SPACE
    const dy = contentTop - minY
    const section: CanvasSection = {
      page,
      screens,
      dy,
      x: minX - SECTION_PAD,
      y: cursor,
      width: maxX - minX + SECTION_PAD * 2,
      height: SECTION_TITLE_H + SECTION_LABEL_SPACE + (maxY - minY) + SECTION_PAD,
    }
    if (!screens.length) section.empty = { x: minX, y: contentTop, width: EMPTY_W, height: EMPTY_H }
    out.push(section)
    cursor = section.y + section.height + SECTION_GAP
  }
  return out
}
