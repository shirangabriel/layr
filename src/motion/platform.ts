/**
 * Which platform's motion plays. Motion follows the operating system, not the design system: a
 * screen designed for an iPhone moves like iOS whatever its theme.
 */
import { getDevice } from '../scene/devices.ts'
import type { MotionPlatform } from './types.ts'

/** From a screen's device preset (desktop uses web motion for now). */
export function motionPlatformForDevice(deviceId: string | undefined): MotionPlatform {
  const p = deviceId ? getDevice(deviceId)?.platform : undefined
  return p === 'ios' ? 'ios' : p === 'android' ? 'android' : 'web'
}

/** From the browser it runs in (device preview, share links); null on a desktop browser. */
export function motionPlatformForUserAgent(ua: string, maxTouchPoints = 0): MotionPlatform | null {
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios'
  // iPadOS reports a Mac user agent; touch gives it away.
  if (/macintosh/i.test(ua) && maxTouchPoints > 1) return 'ios'
  return null
}
