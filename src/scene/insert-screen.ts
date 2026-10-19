import { frameForDevice } from './devices'
import { SCREEN_GAP, reflowScreensHorizontally } from './layout'
import type { SceneMutation } from './mutations'
import { resolveDeviceId } from './orientation-layout'
import {
  screenOrientation,
  type MobileScreen,
  type Scene,
} from './types'

export type InsertSide = 'left' | 'right' | 'above' | 'below'

const ROW_Y_TOLERANCE = 48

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
  return `Screen ${scene.screens.length + 1}`
}

function createBlankScreen(
  scene: Scene,
  anchor: MobileScreen,
  side: InsertSide,
): MobileScreen {
  const deviceId = resolveDeviceId(anchor)
  const orientation = screenOrientation(anchor)
  const frame = frameForDevice(deviceId, orientation)

  let x = anchor.x
  let y = anchor.y
  if (side === 'left') x = anchor.x - frame.width - SCREEN_GAP
  if (side === 'right') x = anchor.x + anchor.width + SCREEN_GAP
  if (side === 'above') y = anchor.y - frame.height - SCREEN_GAP
  if (side === 'below') y = anchor.y + anchor.height + SCREEN_GAP

  return {
    id: uniqueScreenId(scene),
    name: blankScreenName(scene),
    x,
    y,
    width: frame.width,
    height: frame.height,
    orientation,
    deviceId,
    statusBar: true,
    elements: [],
    landscapeElements: [],
  }
}

/** Reflow only screens that share the anchor’s row (similar y). */
function reflowRow(
  screens: MobileScreen[],
  anchorId: string,
): MobileScreen[] {
  const anchor = screens.find((s) => s.id === anchorId)
  if (!anchor) return screens

  const inRow = screens.filter(
    (s) => Math.abs(s.y - anchor.y) <= ROW_Y_TOLERANCE,
  )
  const laid = reflowScreensHorizontally(
    inRow.map((s) => ({ ...s, y: anchor.y })),
  )
  const byId = new Map(laid.map((s) => [s.id, s]))
  return screens.map((s) => byId.get(s.id) ?? s)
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
): { mutations: SceneMutation[]; screenId: string } | null {
  const anchor = scene.screens.find((s) => s.id === anchorId)
  if (!anchor) return null

  const blank = createBlankScreen(scene, anchor, side)
  let nextScreens = [...scene.screens, blank]

  if (side === 'left' || side === 'right') {
    nextScreens = reflowRow(nextScreens, blank.id)
  }

  const mutations = mutationsFromDiff(scene, nextScreens, blank.id)
  if (mutations.length === 0) return null
  return { mutations, screenId: blank.id }
}
