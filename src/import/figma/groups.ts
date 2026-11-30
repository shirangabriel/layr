/**
 * Which pages came from a Figma import, grouped by import, so a whole import can be
 * removed at once. A page counts only when every screen on it came from Figma: a page
 * the user has added their own screens to is left alone.
 */
import type { Scene } from '../../scene/types.ts'

export interface FigmaImportGroup {
  key: string
  pageIds: string[]
  screens: number
}

export function figmaImports(scene: Scene): FigmaImportGroup[] {
  const groups = new Map<string, FigmaImportGroup>()
  for (const page of scene.pages) {
    const screens = scene.screens.filter((s) => s.pageId === page.id)
    if (!screens.length || !screens.every((s) => s.source?.figma)) continue
    const f = screens[0]!.source!.figma!
    // Imports before importId existed group by file.
    const key = f.importId ?? `file:${f.fileKey}`
    if (screens.some((s) => (s.source!.figma!.importId ?? `file:${s.source!.figma!.fileKey}`) !== key)) continue
    const g = groups.get(key) ?? { key, pageIds: [], screens: 0 }
    g.pageIds.push(page.id)
    g.screens += screens.length
    groups.set(key, g)
  }
  return [...groups.values()]
}

export function figmaImportOfPage(scene: Scene, pageId: string): FigmaImportGroup | undefined {
  return figmaImports(scene).find((g) => g.pageIds.includes(pageId))
}
