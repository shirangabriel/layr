/**
 * Native transitions as data: for a platform and an intent, the keyframes of the screen that
 * arrives and the one that leaves, how a back plays, and which back gesture drives it. Pure and
 * serialisable: the device preview plays plans with the Web Animations API, and the share page gets
 * them baked in as JSON. See docs/native-motion.md.
 */
import { MOTION_TOKENS, timingFor, type MotionUse } from './tokens.ts'
import type { MotionPlatform, TransitionIntent } from './types.ts'

/** A Web Animations keyframe (CSS properties in camelCase, optional `offset`). */
export type Frame = Record<string, string | number>

export interface Timing {
  duration: number
  easing: string
}

export interface TransitionPlan {
  platform: MotionPlatform
  intent: TransitionIntent
  /** Forward: the screen arriving, and the one it covers. */
  enter: Frame[]
  exit: Frame[]
  timing: Timing
  /** Back: the screen leaving (on top) and the one revealed under it. */
  back: { leave: Frame[]; reveal: Frame[]; timing: Timing }
  /**
   * `sheet` / `dialog`: only the arriving screen's sheet or dialog moves (`enter` applies to it) and
   * its scrim fades (`scrim`); the rest of the arriving screen shows at once.
   */
  modalOnly?: 'sheet' | 'dialog'
  scrim?: Frame[]
  /** iOS modal: the arriving screen is a card, the previous one stays shrunken behind it. */
  card?: boolean
  /** Back gesture: iOS edge swipe, dragging an iOS card down, Android predictive back. */
  gesture?: 'edge-swipe' | 'drag-down' | 'predictive'
  /** Share of the back animation the gesture scrubs through (predictive back shrinks, then commits). */
  gestureRange?: number
}

/** iOS card: the gap above the card, and the look of the screen behind it. */
export const CARD_GAP = 10
export const CARD_RADIUS = 10
export function cardBehind(safeTop: number): Frame {
  return { transform: `translateY(${safeTop}px) scale(0.92)`, borderRadius: `${CARD_RADIUS}px`, filter: 'brightness(0.82)' }
}

const reverse = (frames: Frame[]): Frame[] =>
  frames
    .slice()
    .reverse()
    .map((f) => ('offset' in f ? { ...f, offset: 1 - (f.offset as number) } : f))

const timing = (platform: MotionPlatform, use: MotionUse): Timing => timingFor(MOTION_TOKENS[platform][use])

/** Scrim fades in from transparent to the theme's colour (an implicit end keyframe). */
const SCRIM_IN: Frame[] = [{ backgroundColor: 'rgba(0, 0, 0, 0)', backdropFilter: 'blur(0px)', offset: 0 }]

function plan(platform: MotionPlatform, intent: TransitionIntent, safeTop: number): TransitionPlan {
  const base = { platform, intent }
  const reversed = (enter: Frame[], exit: Frame[], t: Timing) => ({ leave: reverse(enter), reveal: reverse(exit), timing: t })

  if (intent === 'none') {
    const t = { duration: 0, easing: 'linear' }
    return { ...base, enter: [], exit: [], timing: t, back: { leave: [], reveal: [], timing: t } }
  }

  if (intent === 'sheet' || intent === 'dialog') {
    const t = timing(platform, intent)
    const enter: Frame[] =
      intent === 'sheet'
        ? [{ transform: 'translateY(100%)' }, { transform: 'translateY(0%)' }]
        : platform === 'ios'
          ? [{ opacity: 0, transform: 'scale(1.15)' }, { opacity: 1, transform: 'scale(1)' }]
          : platform === 'android'
            ? [{ opacity: 0, transform: 'scale(0.8)' }, { opacity: 1, transform: 'scale(1)' }]
            : [{ opacity: 0, transform: 'scale(0.95)' }, { opacity: 1, transform: 'scale(1)' }]
    // Dismissing a dialog fades it out rather than reversing the scale (all three platforms).
    const leave: Frame[] = intent === 'dialog' ? [{ opacity: 1 }, { opacity: 0 }] : reverse(enter)
    return {
      ...base,
      enter,
      exit: [],
      timing: t,
      back: { leave, reveal: [], timing: t },
      modalOnly: intent,
      scrim: SCRIM_IN,
      gesture: intent === 'sheet' && platform === 'ios' ? 'drag-down' : platform === 'android' ? 'predictive' : undefined,
      gestureRange: platform === 'android' ? 0.4 : 1,
    }
  }

  if (intent === 'fade') {
    const t = timing(platform, 'fade')
    if (platform === 'android') {
      // Material fade through: the old screen fades out first, the new one fades and scales in.
      const exit: Frame[] = [{ opacity: 1 }, { opacity: 0, offset: 0.35 }, { opacity: 0 }]
      const enter: Frame[] = [
        { opacity: 0, transform: 'scale(0.92)' },
        { opacity: 0, transform: 'scale(0.92)', offset: 0.35 },
        { opacity: 1, transform: 'scale(1)' },
      ]
      return { ...base, enter, exit, timing: t, back: reversed(enter, exit, t) }
    }
    const enter: Frame[] = [{ opacity: 0 }, { opacity: 1 }]
    return { ...base, enter, exit: [], timing: t, back: { leave: reverse(enter), reveal: [], timing: t } }
  }

  if (platform === 'ios') {
    if (intent === 'push') {
      const t = timing('ios', 'navigation')
      const enter: Frame[] = [
        { transform: 'translateX(100%)', boxShadow: '0 0 0 rgba(0, 0, 0, 0)' },
        { transform: 'translateX(0%)', boxShadow: '-8px 0 24px rgba(0, 0, 0, 0.12)' },
      ]
      const exit: Frame[] = [
        { transform: 'translateX(0%)', filter: 'brightness(1)' },
        { transform: 'translateX(-30%)', filter: 'brightness(0.9)' },
      ]
      return { ...base, enter, exit, timing: t, back: reversed(enter, exit, t), gesture: 'edge-swipe', gestureRange: 1 }
    }
    // modal: a card rises over the previous screen, which shrinks back behind it.
    const t = timing('ios', 'modal')
    const enter: Frame[] = [{ transform: 'translateY(100%)' }, { transform: 'translateY(0%)' }]
    const exit: Frame[] = [
      { transform: 'translateY(0px) scale(1)', borderRadius: '0px', filter: 'brightness(1)' },
      cardBehind(safeTop),
    ]
    return { ...base, enter, exit, timing: t, back: reversed(enter, exit, t), card: true, gesture: 'drag-down', gestureRange: 1 }
  }

  if (platform === 'android') {
    // Predictive back: the screen shrinks and drifts while you drag, then leaves; the one
    // behind comes forward.
    const predictive = (t: Timing): TransitionPlan['back'] => ({
      leave: [
        { transform: 'translateX(0%) scale(1)', borderRadius: '0px', opacity: 1 },
        { transform: 'translateX(6%) scale(0.9)', borderRadius: '28px', opacity: 1, offset: 0.4 },
        { transform: 'translateX(12%) scale(0.9)', borderRadius: '28px', opacity: 0 },
      ],
      reveal: [
        { transform: 'scale(0.96)', filter: 'brightness(0.8)' },
        { transform: 'scale(1)', filter: 'brightness(1)' },
      ],
      timing: t,
    })
    if (intent === 'push') {
      // Material shared axis X.
      const t = timing('android', 'navigation')
      const enter: Frame[] = [
        { transform: 'translateX(30px)', opacity: 0 },
        { opacity: 0, offset: 0.3 },
        { transform: 'translateX(0px)', opacity: 1 },
      ]
      const exit: Frame[] = [
        { transform: 'translateX(0px)', opacity: 1 },
        { opacity: 0, offset: 0.3 },
        { transform: 'translateX(-30px)', opacity: 0 },
      ]
      return { ...base, enter, exit, timing: t, back: predictive(t), gesture: 'predictive', gestureRange: 0.4 }
    }
    // modal: a full-screen dialog rises in over the previous screen.
    const t = timing('android', 'modal')
    const enter: Frame[] = [
      { transform: 'translateY(48px)', opacity: 0 },
      { transform: 'translateY(0px)', opacity: 1 },
    ]
    return { ...base, enter, exit: [], timing: t, back: predictive(t), gesture: 'predictive', gestureRange: 0.4 }
  }

  // web
  if (intent === 'push') {
    const t = timing('web', 'navigation')
    const enter: Frame[] = [
      { transform: 'translateX(24px)', opacity: 0 },
      { transform: 'translateX(0px)', opacity: 1 },
    ]
    const exit: Frame[] = [
      { transform: 'translateX(0px)', opacity: 1 },
      { transform: 'translateX(-24px)', opacity: 0 },
    ]
    return { ...base, enter, exit, timing: t, back: reversed(enter, exit, t) }
  }
  const t = timing('web', 'modal')
  const enter: Frame[] = [
    { transform: 'scale(0.96)', opacity: 0 },
    { transform: 'scale(1)', opacity: 1 },
  ]
  return { ...base, enter, exit: [], timing: t, back: { leave: reverse(enter), reveal: [], timing: t } }
}

/** With reduced motion every movement becomes a short crossfade (sheets and dialogs just fade). */
function reduced(p: TransitionPlan): TransitionPlan {
  if (p.intent === 'none') return p
  const t = { duration: 150, easing: 'ease-out' }
  const fadeIn: Frame[] = [{ opacity: 0 }, { opacity: 1 }]
  return {
    ...p,
    enter: fadeIn,
    exit: [],
    timing: t,
    back: { leave: reverse(fadeIn), reveal: [], timing: t },
    card: false,
    gesture: undefined,
  }
}

export interface PlanOptions {
  /** Top safe area (status bar) in px, for the iOS card. */
  safeTop?: number
  reducedMotion?: boolean
}

export function planTransition(platform: MotionPlatform, intent: TransitionIntent, opts: PlanOptions = {}): TransitionPlan {
  const p = plan(platform, intent, opts.safeTop ?? 0)
  return opts.reducedMotion ? reduced(p) : p
}

/**
 * The intent when an action doesn't name one: a sheet or dialog on the target opens as such;
 * otherwise phones push and the web crossfades.
 */
export function defaultTransition(platform: MotionPlatform, targetModal?: 'sheet' | 'dialog' | null): TransitionIntent {
  if (targetModal) return targetModal
  return platform === 'web' ? 'fade' : 'push'
}
