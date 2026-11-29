import type { TargetPlatform } from '../projects/types'
import { SCREEN_GAP, reflowRow } from './layout'
import type { SceneMutation } from './mutations'
import { resolveDeviceId } from './orientation-layout'
import {
  createBlankMultiPlatformScreen,
  normalizeScreen,
  projectScreen,
} from './platform-layout'
import {
  screenOrientation,
  screensOnActivePage,
  type MobileScreen,
  type Scene,
} from './types'

export type InsertSide = 'left' | 'right' | 'above' | 'below'

function uniqueScreenId(scene: Scene): string {
  const used = new Set(scene.screens.map((s) => s.id))
  let n = scene.screens.length + 1
  let id = `screen-${n}`
  while (used.has(id)) {
    n += 1
    id = `screen-${n}`
  }
  return id
}

function blankScreenName(scene: Scene): string {
  const onPage = screensOnActivePage(scene).length
  return `Screen ${onPage + 1}`
}

function createBlankScreen(
  scene: Scene,
  anchor: MobileScreen,
  side: InsertSide,
  platforms: TargetPlatform[],
  activePlatform: TargetPlatform,
): MobileScreen {
  const orientation = screenOrientation(anchor)
  const frame = {
    width: anchor.width,
    height: anchor.height,
  }

  let x = anchor.x
  let y = anchor.y
  if (side === 'left') x = anchor.x - frame.width - SCREEN_GAP
  if (side === 'right') x = anchor.x + anchor.width + SCREEN_GAP
  if (side === 'above') y = anchor.y - frame.height - SCREEN_GAP
  if (side === 'below') y = anchor.y + anchor.height + SCREEN_GAP

  const blank = createBlankMultiPlatformScreen({
    id: uniqueScreenId(scene),
    name: blankScreenName(scene),
    x,
    y,
    platforms,
    orientation,
    pageId: anchor.pageId || scene.activePageId,
  })

  // Match anchor device on the active platform when possible
  const deviceId = resolveDeviceId(anchor)
  const normalized = normalizeScreen(blank, platforms)
  const layouts = { ...(normalized.layouts ?? {}) }
  const active = layouts[activePlatform]
  if (active) {
    layouts[activePlatform] = {
      ...active,
      deviceId,
      width: frame.width,
      height: frame.height,
      orientation:
        activePlatform === 'mobile' ? orientation : active.orientation,
    }
  }

  return projectScreen({ ...normalized, layouts }, activePlatform)
}

function mutationsFromDiff(
  prev: Scene,
  nextScreens: MobileScreen[],
  newId: string,
): SceneMutation[] {
  const placed = nextScreens.find((s) => s.id === newId)
  if (!placed) return []

  const mutations: SceneMutation[] = [{ op: 'addScreen', screen: placed }]

  for (const s of nextScreens) {
    if (s.id === newId) continue
    const before = prev.screens.find((p) => p.id === s.id)
    if (!before) continue
    const props: Partial<MobileScreen> = {}
    if (s.x !== before.x) props.x = s.x
    if (s.y !== before.y) props.y = s.y
    if (Object.keys(props).length === 0) continue
    mutations.push({ op: 'updateScreen', screenId: s.id, props })
  }

  return mutations
}

/**
 * Insert an empty screen on a side of `anchorId`.
 * Left/right reflows that row; above/below places in a new vertical slot.
 */
export function insertScreenAdjacent(
  scene: Scene,
  anchorId: string,
  side: InsertSide,
  platforms: TargetPlatform[] = ['mobile'],
  activePlatform: TargetPlatform = 'mobile',
): { mutations: SceneMutation[]; screenId: string } | null {
  const anchor = scene.screens.find((s) => s.id === anchorId)
  if (!anchor) return null

  const blank = createBlankScreen(
    scene,
    anchor,
    side,
    platforms,
    activePlatform,
  )
  // Reflow only within the active page so other pages' positions stay put.
  const otherPages = scene.screens.filter((s) => s.pageId !== blank.pageId)
  let pageScreens = [
    ...scene.screens.filter((s) => s.pageId === blank.pageId),
    blank,
  ]

  if (side === 'left' || side === 'right') {
    pageScreens = reflowRow(pageScreens, blank.id)
  }

  const nextScreens = [...otherPages, ...pageScreens]
  const mutations = mutationsFromDiff(scene, nextScreens, blank.id)
  if (mutations.length === 0) return null
  return { mutations, screenId: blank.id }
}
