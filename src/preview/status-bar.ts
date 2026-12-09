/**
 * The iOS status bar style for the device preview, shared by the server (written into the
 * /preview HTML, which iOS reads when a Home Screen web app is added and launched) and the page.
 *
 * iOS fixes the style for the whole session, so it follows the screen the preview opens on:
 * `black-translucent` (page under the bar, always white text) when that screen runs edge to edge
 * with light text, `default` (dark text, page below the bar) otherwise.
 */
import { screenShowsStatusBar } from '../scene/orientation-layout.js'
import type { MobileScreen, Scene } from '../scene/types.js'

export type IosBarStyle = 'default' | 'black-translucent'

/** The screen the preview opens on without `?screen=`: the first journey's start, else the first on the active page. */
export function firstScreenId(scene: Scene): string | undefined {
  const journeyStart = scene.journeys?.find((j) => j.steps.length)?.steps[0]
  if (journeyStart && scene.screens.some((s) => s.id === journeyStart)) return journeyStart
  return (scene.screens.find((s) => s.pageId === scene.activePageId) ?? scene.screens[0])?.id
}

export function isEdgeToEdge(screen: MobileScreen | undefined): boolean {
  return Boolean(screen && screenShowsStatusBar(screen) && screen.statusBarOverlay)
}

export function iosBarStyleFor(scene: Scene, screenId: string | null | undefined): IosBarStyle {
  const screen = scene.screens.find((s) => s.id === (screenId || firstScreenId(scene)))
  return isEdgeToEdge(screen) && screen!.statusBarOverlay === 'light' ? 'black-translucent' : 'default'
}
