import type { DevicePlatform } from '../scene/devices'
import { STATUS_BAR_HEIGHT } from '../scene/types'

interface Props {
  platform: DevicePlatform
  /** Use light icons/text (for dark screen backgrounds) */
  light?: boolean
}

function AppleStatusIcons() {
  return (
    <>
      <svg className="device-status-signal" viewBox="0 0 18 12" width="17" height="11">
        <rect x="0" y="8" width="3" height="4" rx="0.6" fill="currentColor" />
        <rect x="5" y="5" width="3" height="7" rx="0.6" fill="currentColor" />
        <rect x="10" y="2" width="3" height="10" rx="0.6" fill="currentColor" />
        <rect
          x="15"
          y="0"
          width="3"
          height="12"
          rx="0.6"
          fill="currentColor"
          opacity="0.35"
        />
      </svg>
      <svg className="device-status-wifi" viewBox="0 0 16 12" width="15" height="11">
        <path
          fill="currentColor"
          d="M8 9.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Zm0-3.2c1.7 0 3.2.7 4.3 1.8l-1.3 1.3A4.1 4.1 0 0 0 8 8.2c-1.1 0-2.1.4-2.9 1.1L3.8 8C4.9 7.1 6.4 6.4 8 6.4Zm0-3.3c2.6 0 4.9 1 6.7 2.7L13.4 7A7.6 7.6 0 0 0 8 4.7c-2.1 0-4 .8-5.4 2.1L1.3 5.8A10.4 10.4 0 0 1 8 3.1Z"
        />
      </svg>
      <svg className="device-status-battery" viewBox="0 0 28 14" width="24" height="11">
        <rect
          x="0.75"
          y="0.75"
          width="23"
          height="12.5"
          rx="2.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          opacity="0.45"
        />
        <rect x="2.5" y="2.5" width="18" height="9" rx="1.5" fill="currentColor" />
        <path
          d="M25.5 4.5v5c1.2-.6 1.2-4.4 0-5Z"
          fill="currentColor"
          opacity="0.45"
        />
      </svg>
    </>
  )
}

/** Pixel / Material system icons (Android 12+ style). */
function AndroidStatusIcons() {
  return (
    <>
      {/* Wi‑Fi */}
      <svg viewBox="0 0 24 24" width="16" height="16" className="device-status-wifi">
        <path
          fill="currentColor"
          d="M12 18.5a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5Zm0-4.6c1.9 0 3.6.8 4.8 2l-1.5 1.5a4.8 4.8 0 0 0-6.6 0L7.2 15.9a6.7 6.7 0 0 1 4.8-2Zm0-4.4c3.1 0 5.9 1.2 8 3.3l-1.5 1.5a9.1 9.1 0 0 0-13 0L4 12.8a11.5 11.5 0 0 1 8-3.3Z"
        />
      </svg>
      {/* Cellular signal — Material rounded bars */}
      <svg viewBox="0 0 24 24" width="16" height="16" className="device-status-signal">
        <path
          fill="currentColor"
          d="M6.5 16.5c.8 0 1.5.7 1.5 1.5v1c0 .8-.7 1.5-1.5 1.5S5 19.8 5 19v-1c0-.8.7-1.5 1.5-1.5Zm5-4c.8 0 1.5.7 1.5 1.5v5c0 .8-.7 1.5-1.5 1.5S10 19.8 10 19v-5c0-.8.7-1.5 1.5-1.5Zm5-4c.8 0 1.5.7 1.5 1.5v9c0 .8-.7 1.5-1.5 1.5S15 19.8 15 19v-9c0-.8.7-1.5 1.5-1.5Zm5-4c.8 0 1.5.7 1.5 1.5v13c0 .8-.7 1.5-1.5 1.5S20 19.8 20 19V6c0-.8.7-1.5 1.5-1.5Z"
        />
      </svg>
      {/* Battery with percentage — Pixel-style capsule */}
      <span className="device-status-android-battery">
        <svg viewBox="0 0 28 14" width="22" height="11" aria-hidden>
          <rect
            x="0.6"
            y="1.2"
            width="23.5"
            height="11.6"
            rx="3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <rect x="2.2" y="2.8" width="16" height="8.4" rx="1.8" fill="currentColor" />
          <path
            d="M25.2 4.2c1.3.5 1.3 5.1 0 5.6V4.2Z"
            fill="currentColor"
            opacity="0.55"
          />
        </svg>
        <span className="device-status-android-pct">80</span>
      </span>
    </>
  )
}

export function DeviceStatusBar({ platform, light = false }: Props) {
  const isIos = platform === 'ios'
  const ink = light ? '#FFFFFF' : isIos ? '#000000' : '#1C1B1F'

  return (
    <div
      className={`device-status-bar ${isIos ? 'is-apple' : 'is-android'} ${light ? 'is-light' : ''}`}
      style={{ height: STATUS_BAR_HEIGHT, color: ink }}
      aria-hidden
    >
      {isIos ? (
        <>
          <div className="device-status-bar-time">9:41</div>
          <div className="device-status-bar-notch" />
          <div className="device-status-bar-icons">
            <AppleStatusIcons />
          </div>
        </>
      ) : (
        <>
          <div className="device-status-bar-time">9:41</div>
          <div className="device-status-bar-icons device-status-bar-icons-android">
            <AndroidStatusIcons />
          </div>
        </>
      )}
    </div>
  )
}
