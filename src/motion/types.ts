/** Platforms with their own motion language (docs/native-motion.md). Desktop uses web motion for now. */
export const MOTION_PLATFORMS = ['ios', 'android', 'web'] as const
export type MotionPlatform = (typeof MOTION_PLATFORMS)[number]

/**
 * How a navigation plays: the intent, not the animation. Each platform plays its native version
 * (an iOS push slides with the previous screen shifting behind; Android uses the Material shared
 * axis; the web a View Transition-style slide).
 */
export const TRANSITIONS = ['push', 'modal', 'sheet', 'dialog', 'fade', 'none'] as const
export type TransitionIntent = (typeof TRANSITIONS)[number]

export const TRANSITION_NOTES: Record<TransitionIntent, string> = {
  push: 'Forward in a hierarchy (list → detail). iOS: slide in, previous shifts behind, edge-swipe back. Android: Material shared axis X, predictive back. Web: slide + fade.',
  modal: 'A task that interrupts (compose, add, sign in). iOS: card over the shrunken previous screen, drag down to dismiss. Android: full-screen dialog rising in. Web: fade + scale.',
  sheet: "Open the target screen's BottomSheet: only the sheet slides up and its scrim fades in (the target repeats the current screen behind the sheet). The default when the target has an open BottomSheet.",
  dialog: "Open the target screen's Dialog: only the dialog and its scrim animate in. The default when the target has an open Dialog.",
  fade: 'A peer change with no hierarchy. iOS: crossfade. Android: fade through. Web: crossfade.',
  none: 'Instant.',
}

export function isTransitionIntent(v: unknown): v is TransitionIntent {
  return typeof v === 'string' && (TRANSITIONS as readonly string[]).includes(v)
}

export function isMotionPlatform(v: unknown): v is MotionPlatform {
  return typeof v === 'string' && (MOTION_PLATFORMS as readonly string[]).includes(v)
}
