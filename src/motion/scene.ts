/** Transitions for a scene's tap actions: what a navigate plays when it doesn't say. */
import type { MobileScreen } from '../scene/types.ts'
import { defaultTransition } from './transitions.ts'
import { isTransitionIntent, type MotionPlatform, type TransitionIntent } from './types.ts'

/** An open BottomSheet or Dialog on the screen (its default state), if any. */
export function screenModal(screen: Pick<MobileScreen, 'nodes'> | undefined): 'sheet' | 'dialog' | null {
  for (const n of Object.values(screen?.nodes ?? {})) {
    if (n.hidden) continue
    if (n.component === 'BottomSheet') return 'sheet'
    if (n.component === 'Dialog') return 'dialog'
  }
  return null
}

/** The intent a navigate to `target` plays: its own, else the platform's default for that target. */
export function transitionFor(intent: unknown, target: Pick<MobileScreen, 'nodes'> | undefined, platform: MotionPlatform): TransitionIntent {
  return isTransitionIntent(intent) ? intent : defaultTransition(platform, screenModal(target))
}
