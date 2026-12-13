/**
 * Motion tokens per platform, in each platform's own units (docs/native-motion.md):
 * iOS in SwiftUI springs (duration + bounce), Android in Material 3 springs (stiffness + damping
 * ratio, spatial for movement and effects for fades), web in durations and easing curves.
 */
import { springEasing, swiftUISpring, type Spring } from './spring.ts'
import type { MotionPlatform } from './types.ts'

export type MotionSpec =
  | { kind: 'spring'; spring: Spring; /** As the platform names it, for exports and the catalog. */ native: string }
  | { kind: 'timing'; duration: number; easing: string; native: string }

/** What a motion token is used for. */
export type MotionUse = 'navigation' | 'modal' | 'fade' | 'sheet' | 'dialog'

const ios = (duration: number, bounce: number, native: string): MotionSpec => ({ kind: 'spring', spring: swiftUISpring(duration, bounce), native })
const m3 = (stiffness: number, dampingRatio: number, native: string): MotionSpec => ({ kind: 'spring', spring: { stiffness, dampingRatio }, native })
const web = (duration: number, easing: string, native: string): MotionSpec => ({ kind: 'timing', duration, easing, native })

export const MOTION_TOKENS: Record<MotionPlatform, Record<MotionUse, MotionSpec>> = {
  ios: {
    // UIKit / SwiftUI navigation and presentation use critically damped springs (`.smooth`).
    navigation: ios(0.5, 0, '.smooth (duration 0.5, bounce 0)'),
    modal: ios(0.5, 0, '.smooth (duration 0.5, bounce 0)'),
    sheet: ios(0.5, 0, '.smooth (duration 0.5, bounce 0)'),
    dialog: ios(0.3, 0, '.spring(duration: 0.3, bounce: 0)'),
    fade: ios(0.35, 0, '.easeInOut-like spring (duration 0.35)'),
  },
  android: {
    // Material 3 motion scheme (standard): spatial springs move things, effects springs fade them.
    navigation: m3(700, 0.9, 'MotionScheme.standard() defaultSpatialSpec'),
    modal: m3(700, 0.9, 'MotionScheme.standard() defaultSpatialSpec'),
    sheet: m3(700, 0.9, 'MotionScheme.standard() defaultSpatialSpec'),
    dialog: m3(1400, 0.9, 'MotionScheme.standard() fastSpatialSpec'),
    fade: m3(1600, 1, 'MotionScheme.standard() defaultEffectsSpec'),
  },
  web: {
    navigation: web(250, 'cubic-bezier(0.2, 0, 0, 1)', 'View Transition, emphasized decelerate'),
    modal: web(220, 'cubic-bezier(0.2, 0, 0, 1)', 'dialog fade + scale'),
    sheet: web(250, 'cubic-bezier(0.2, 0, 0, 1)', 'sheet slide'),
    dialog: web(180, 'cubic-bezier(0.2, 0, 0, 1)', 'dialog fade + scale'),
    fade: web(180, 'ease-out', 'crossfade'),
  },
}

/** Duration (ms) and easing for the Web Animations API. */
export function timingFor(spec: MotionSpec): { duration: number; easing: string } {
  return spec.kind === 'spring' ? springEasing(spec.spring) : { duration: spec.duration, easing: spec.easing }
}
