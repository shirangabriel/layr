import type { ScreenOrientation } from './types'

export type DevicePlatform = 'ios' | 'android'

export interface DevicePreset {
  id: string
  name: string
  platform: DevicePlatform
  /** Portrait logical size (pt / dp) */
  width: number
  height: number
}

/** Typical mobile frames used in product design (logical points). */
export const DEVICE_PRESETS: DevicePreset[] = [
  // iOS
  { id: 'iphone-se', name: 'iPhone SE', platform: 'ios', width: 375, height: 667 },
  { id: 'iphone-13-mini', name: 'iPhone 13 mini', platform: 'ios', width: 375, height: 812 },
  { id: 'iphone-14', name: 'iPhone 14 / 15', platform: 'ios', width: 390, height: 844 },
  { id: 'iphone-14-plus', name: 'iPhone 14/15 Plus', platform: 'ios', width: 428, height: 926 },
  { id: 'iphone-15-pro-max', name: 'iPhone 15 Pro Max', platform: 'ios', width: 430, height: 932 },
  { id: 'iphone-16-pro', name: 'iPhone 16 Pro', platform: 'ios', width: 402, height: 874 },
  // Android
  { id: 'android-compact', name: 'Android Compact', platform: 'android', width: 360, height: 800 },
  { id: 'android-medium', name: 'Android Medium', platform: 'android', width: 384, height: 854 },
  { id: 'pixel-7', name: 'Pixel 7 / 8', platform: 'android', width: 412, height: 915 },
  { id: 'pixel-8-pro', name: 'Pixel 8 Pro', platform: 'android', width: 448, height: 998 },
  { id: 'galaxy-s', name: 'Galaxy S class', platform: 'android', width: 360, height: 780 },
]

export const DEFAULT_DEVICE_ID = 'iphone-14'

export function getDevice(id: string | undefined | null): DevicePreset {
  return DEVICE_PRESETS.find((d) => d.id === id) ?? DEVICE_PRESETS.find((d) => d.id === DEFAULT_DEVICE_ID)!
}

export function devicesByPlatform(platform: DevicePlatform): DevicePreset[] {
  return DEVICE_PRESETS.filter((d) => d.platform === platform)
}

export function frameForDevice(
  deviceId: string | undefined,
  orientation: ScreenOrientation,
): { width: number; height: number } {
  const d = getDevice(deviceId)
  return orientation === 'landscape'
    ? { width: d.height, height: d.width }
    : { width: d.width, height: d.height }
}

/** Best-effort match when older scenes lack deviceId. */
export function inferDeviceId(
  width: number,
  height: number,
  orientation?: ScreenOrientation,
): string {
  const portraitW = orientation === 'landscape' ? height : Math.min(width, height)
  const portraitH = orientation === 'landscape' ? width : Math.max(width, height)
  let best = DEFAULT_DEVICE_ID
  let bestDist = Infinity
  for (const d of DEVICE_PRESETS) {
    const dist = Math.abs(d.width - portraitW) + Math.abs(d.height - portraitH)
    if (dist < bestDist) {
      bestDist = dist
      best = d.id
    }
  }
  return best
}
