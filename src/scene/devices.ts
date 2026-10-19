import type { ScreenOrientation } from './types'

export type DevicePlatform = 'ios' | 'android'

export interface DevicePreset {
  id: string
  name: string
  platform: DevicePlatform
  /** Portrait logical size (pt / dp) */
  width: number
  height: number
  /**
   * Whether this device shows a bottom home indicator / gesture bar.
   * False for classic home-button phones (iPhone SE).
   */
  homeIndicator?: boolean
}

/** Typical mobile frames used in product design (logical points). */
export const DEVICE_PRESETS: DevicePreset[] = [
  // iOS
  {
    id: 'iphone-se',
    name: 'iPhone SE',
    platform: 'ios',
    width: 375,
    height: 667,
    homeIndicator: false,
  },
  {
    id: 'iphone-13-mini',
    name: 'iPhone 13 mini',
    platform: 'ios',
    width: 375,
    height: 812,
    homeIndicator: true,
  },
  {
    id: 'iphone-14',
    name: 'iPhone 14 / 15',
    platform: 'ios',
    width: 390,
    height: 844,
    homeIndicator: true,
  },
  {
    id: 'iphone-14-plus',
    name: 'iPhone 14/15 Plus',
    platform: 'ios',
    width: 428,
    height: 926,
    homeIndicator: true,
  },
  {
    id: 'iphone-15-pro-max',
    name: 'iPhone 15 Pro Max',
    platform: 'ios',
    width: 430,
    height: 932,
    homeIndicator: true,
  },
  {
    id: 'iphone-16-pro',
    name: 'iPhone 16 Pro',
    platform: 'ios',
    width: 402,
    height: 874,
    homeIndicator: true,
  },
  // Android (gesture navigation bar by default)
  {
    id: 'android-compact',
    name: 'Android Compact',
    platform: 'android',
    width: 360,
    height: 800,
    homeIndicator: true,
  },
  {
    id: 'android-medium',
    name: 'Android Medium',
    platform: 'android',
    width: 384,
    height: 854,
    homeIndicator: true,
  },
  {
    id: 'pixel-7',
    name: 'Pixel 7 / 8',
    platform: 'android',
    width: 412,
    height: 915,
    homeIndicator: true,
  },
  {
    id: 'pixel-8-pro',
    name: 'Pixel 8 Pro',
    platform: 'android',
    width: 448,
    height: 998,
    homeIndicator: true,
  },
  {
    id: 'galaxy-s',
    name: 'Galaxy S class',
    platform: 'android',
    width: 360,
    height: 780,
    homeIndicator: true,
  },
]

export const DEFAULT_DEVICE_ID = 'iphone-14'

export function getDevice(id: string | undefined | null): DevicePreset {
  return DEVICE_PRESETS.find((d) => d.id === id) ?? DEVICE_PRESETS.find((d) => d.id === DEFAULT_DEVICE_ID)!
}

/** True when the preset renders a bottom home / gesture indicator. */
export function deviceHasHomeIndicator(deviceId: string | undefined | null): boolean {
  return getDevice(deviceId).homeIndicator !== false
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
