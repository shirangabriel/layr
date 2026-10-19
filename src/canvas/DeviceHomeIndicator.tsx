import type { DevicePlatform } from '../scene/devices'
import { HOME_INDICATOR_HEIGHT } from '../scene/types'

interface Props {
  platform: DevicePlatform
  /** Use a light pill (for dark screen backgrounds) */
  light?: boolean
}

/**
 * Bottom device chrome: iOS home indicator (swipe-up bar) or
 * Android gesture hint. Positioned inside the mockup safe area.
 */
export function DeviceHomeIndicator({ platform, light = false }: Props) {
  const isIos = platform === 'ios'
  return (
    <div
      className={`device-home-indicator ${isIos ? 'is-apple' : 'is-android'} ${light ? 'is-light' : ''}`}
      style={{ height: HOME_INDICATOR_HEIGHT }}
      aria-hidden
    >
      <span className="device-home-indicator-pill" />
    </div>
  )
}
