import { ROW_Y_TOLERANCE, reflowRowAtY } from './layout'
import type { SceneMutation } from './mutations'
import type { MobileScreen, Scene } from './types'

/**
 * Remove a screen and close the gap in its horizontal row (same page only).
 */
export function removeScreenAndReflow(
  scene: Scene,
  screenId: string,
): SceneMutation[] | null {
  const doomed = scene.screens.find((s) => s.id === screenId)
  if (!doomed) return null

  const pageId = doomed.pageId
  const otherPages = scene.screens.filter((s) => s.pageId !== pageId)
  const remainingOnPage = scene.screens.filter(
    (s) => s.pageId === pageId && s.id !== screenId,
  )
  const peers = remainingOnPage.filter(
    (s) => Math.abs(s.y - doomed.y) <= ROW_Y_TOLERANCE,
  )
  const nextOnPage =
    peers.length > 0
      ? reflowRowAtY(remainingOnPage, doomed.y)
      : remainingOnPage
  const nextScreens = [...otherPages, ...nextOnPage]

  const mutations: SceneMutation[] = [{ op: 'removeScreen', screenId }]

  for (const s of nextOnPage) {
    const before = remainingOnPage.find((p) => p.id === s.id)
    if (!before) continue
    if (s.x === before.x && s.y === before.y) continue
    const props: Partial<MobileScreen> = {}
    if (s.x !== before.x) props.x = s.x
    if (s.y !== before.y) props.y = s.y
    mutations.push({ op: 'updateScreen', screenId: s.id, props })
  }

  void nextScreens
  return mutations
}

/**
 * Restore a deleted screen and reflow its row (for undo).
 */
export function restoreScreenAndReflow(
  scene: Scene,
  screen: MobileScreen,
): SceneMutation[] {
  const pageId = screen.pageId || scene.activePageId
  const restored = { ...screen, pageId }
  const otherPages = scene.screens.filter((s) => s.pageId !== pageId)
  const withRestored = [
    ...scene.screens.filter((s) => s.pageId === pageId),
    restored,
  ]
  const nextOnPage = reflowRowAtY(withRestored, restored.y)
  const placed = nextOnPage.find((s) => s.id === restored.id) ?? restored

  const mutations: SceneMutation[] = [{ op: 'addScreen', screen: placed }]

  for (const s of nextOnPage) {
    if (s.id === restored.id) continue
    const before = scene.screens.find((p) => p.id === s.id)
    if (!before) continue
    if (s.x === before.x && s.y === before.y) continue
    const props: Partial<MobileScreen> = {}
    if (s.x !== before.x) props.x = s.x
    if (s.y !== before.y) props.y = s.y
    mutations.push({ op: 'updateScreen', screenId: s.id, props })
  }

  void otherPages
  return mutations
}
