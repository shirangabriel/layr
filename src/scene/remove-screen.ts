import { ROW_Y_TOLERANCE, reflowRowAtY } from './layout'
import type { SceneMutation } from './mutations'
import type { MobileScreen, Scene } from './types'

/**
 * Remove a screen and close the gap in its horizontal row.
 */
export function removeScreenAndReflow(
  scene: Scene,
  screenId: string,
): SceneMutation[] | null {
  const doomed = scene.screens.find((s) => s.id === screenId)
  if (!doomed) return null

  const remaining = scene.screens.filter((s) => s.id !== screenId)
  const peers = remaining.filter(
    (s) => Math.abs(s.y - doomed.y) <= ROW_Y_TOLERANCE,
  )
  const nextScreens =
    peers.length > 0 ? reflowRowAtY(remaining, doomed.y) : remaining

  const mutations: SceneMutation[] = [
    { op: 'removeScreen', screenId },
  ]

  for (const s of nextScreens) {
    const before = remaining.find((p) => p.id === s.id)
    if (!before) continue
    if (s.x === before.x && s.y === before.y) continue
    const props: Partial<MobileScreen> = {}
    if (s.x !== before.x) props.x = s.x
    if (s.y !== before.y) props.y = s.y
    mutations.push({ op: 'updateScreen', screenId: s.id, props })
  }

  return mutations
}

/**
 * Restore a deleted screen and reflow its row (for undo).
 */
export function restoreScreenAndReflow(
  scene: Scene,
  screen: MobileScreen,
): SceneMutation[] {
  const withRestored = [...scene.screens, screen]
  const nextScreens = reflowRowAtY(withRestored, screen.y)
  const placed = nextScreens.find((s) => s.id === screen.id) ?? screen

  const mutations: SceneMutation[] = [{ op: 'addScreen', screen: placed }]

  for (const s of nextScreens) {
    if (s.id === screen.id) continue
    const before = scene.screens.find((p) => p.id === s.id)
    if (!before) continue
    if (s.x === before.x && s.y === before.y) continue
    const props: Partial<MobileScreen> = {}
    if (s.x !== before.x) props.x = s.x
    if (s.y !== before.y) props.y = s.y
    mutations.push({ op: 'updateScreen', screenId: s.id, props })
  }

  return mutations
}
