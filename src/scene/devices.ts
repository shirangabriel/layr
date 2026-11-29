import type { TargetPlatform } from '../projects/types.ts'
import type { ScreenOrientation } from './types.ts'

/** OS / surface family for a preset. iOS+Android map to target `mobile`. */
export type DevicePlatform = 'ios' | 'android' | 'web' | 'desktop'

export interface DevicePreset {
  id: string
  name: string
  platform: DevicePlatform
  /** Portrait / default logical size */
  width: number
  height: number
  /**
   * Whether this device shows a bottom home indicator / gesture bar.
   * False for classic home-button phones (iPhone SE) and artboards.
   */
  homeIndicator?: boolean
  /** Phone status bar. Defaults true for mobile, false for web/desktop. */
  statusBar?: boolean
}

/** Typical frames used in product design (logical points / CSS px). */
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
  // Android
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
  // Web artboards
  {
    id: 'web-1280',
    name: 'Web · 1280',
    platform: 'web',
    width: 1280,
    height: 800,
    homeIndicator: false,
    statusBar: false,
  },
  {
    id: 'web-1440',
    name: 'Web · 1440',
    platform: 'web',
    width: 1440,
    height: 900,
    homeIndicator: false,
    statusBar: false,
  },
  {
    id: 'web-1920',
    name: 'Web · 1920',
    platform: 'web',
    width: 1920,
    height: 1080,
    homeIndicator: false,
    statusBar: false,
  },
  // Desktop artboards
  {
    id: 'desktop-1280',
    name: 'Desktop · 1280',
    platform: 'desktop',
    width: 1280,
    height: 800,
    homeIndicator: false,
    statusBar: false,
  },
  {
    id: 'desktop-1440',
    name: 'Desktop · 1440',
    platform: 'desktop',
    width: 1440,
    height: 900,
    homeIndicator: false,
    statusBar: false,
  },
  {
    id: 'desktop-1512',
    name: 'Desktop · 1512',
    platform: 'desktop',
    width: 1512,
    height: 982,
    homeIndicator: false,
    statusBar: false,
  },
]

export const DEFAULT_DEVICE_ID = 'iphone-14'
export const DEFAULT_WEB_DEVICE_ID = 'web-1440'
export const DEFAULT_DESKTOP_DEVICE_ID = 'desktop-1280'

export function targetPlatformOf(device: DevicePreset): TargetPlatform {
  if (device.platform === 'web') return 'web'
  if (device.platform === 'desktop') return 'desktop'
  return 'mobile'
}

export function defaultDeviceId(platform: TargetPlatform): string {
  if (platform === 'web') return DEFAULT_WEB_DEVICE_ID
  if (platform === 'desktop') return DEFAULT_DESKTOP_DEVICE_ID
  return DEFAULT_DEVICE_ID
}

export function getDevice(id: string | undefined | null): DevicePreset {
  return (
    DEVICE_PRESETS.find((d) => d.id === id) ??
    DEVICE_PRESETS.find((d) => d.id === DEFAULT_DEVICE_ID)!
  )
}

/** True when the preset renders a bottom home / gesture indicator. */
export function deviceHasHomeIndicator(
  deviceId: string | undefined | null,
): boolean {
  return getDevice(deviceId).homeIndicator === true
}

export function deviceShowsStatusBar(
  deviceId: string | undefined | null,
): boolean {
  const d = getDevice(deviceId)
  if (d.statusBar === false) return false
  if (d.statusBar === true) return true
  return targetPlatformOf(d) === 'mobile'
}

export function devicesByPlatform(platform: DevicePlatform): DevicePreset[] {
  return DEVICE_PRESETS.filter((d) => d.platform === platform)
}

export function devicesForTarget(target: TargetPlatform): DevicePreset[] {
  return DEVICE_PRESETS.filter((d) => targetPlatformOf(d) === target)
}

export function frameForDevice(
  deviceId: string | undefined,
  orientation: ScreenOrientation,
): { width: number; height: number } {
  const d = getDevice(deviceId)
  if (targetPlatformOf(d) !== 'mobile') {
    return { width: d.width, height: d.height }
  }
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
  const portraitW =
    orientation === 'landscape' ? height : Math.min(width, height)
  const portraitH =
    orientation === 'landscape' ? width : Math.max(width, height)
  // Prefer mobile when sizes look phone-like
  const candidates =
    Math.max(width, height) <= 1000
      ? devicesForTarget('mobile')
      : DEVICE_PRESETS
  let best = DEFAULT_DEVICE_ID
  let bestDist = Infinity
  for (const d of candidates) {
    const dist =
      Math.abs(d.width - portraitW) + Math.abs(d.height - portraitH)
    if (dist < bestDist) {
      bestDist = dist
      best = d.id
    }
  }
  // Also try exact artboard match
  for (const d of DEVICE_PRESETS) {
    const dist = Math.abs(d.width - width) + Math.abs(d.height - height)
    if (dist < bestDist) {
      bestDist = dist
      best = d.id
    }
  }
  return best
}
