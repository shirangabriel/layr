import { useDesignSystem } from '../design-system/DesignSystemContext'
import { STATUS_BAR_HEIGHT } from '../scene/types'

interface Props {
  /** Use light icons/text (for dark screen backgrounds) */
  light?: boolean
}

export function DeviceStatusBar({ light = false }: Props) {
  const { pack } = useDesignSystem()
  const ink = light ? '#FFFFFF' : pack.tokens.color.onSurface
  const isApple = pack.adapterId === 'apple'

  return (
    <div
      className={`device-status-bar ${isApple ? 'is-apple' : 'is-material'} ${light ? 'is-light' : ''}`}
      style={{ height: STATUS_BAR_HEIGHT, color: ink }}
      aria-hidden
    >
      <div className="device-status-bar-time">9:41</div>
      {isApple ? (
        <div className="device-status-bar-notch" />
      ) : (
        <div className="device-status-bar-spacer" />
      )}
      <div className="device-status-bar-icons">
        <svg className="device-status-signal" viewBox="0 0 18 12" width="18" height="12">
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
        <svg className="device-status-wifi" viewBox="0 0 16 12" width="16" height="12">
          <path
            fill="currentColor"
            d="M8 9.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Zm0-3.2c1.7 0 3.2.7 4.3 1.8l-1.3 1.3A4.1 4.1 0 0 0 8 8.2c-1.1 0-2.1.4-2.9 1.1L3.8 8C4.9 7.1 6.4 6.4 8 6.4Zm0-3.3c2.6 0 4.9 1 6.7 2.7L13.4 7A7.6 7.6 0 0 0 8 4.7c-2.1 0-4 .8-5.4 2.1L1.3 5.8A10.4 10.4 0 0 1 8 3.1Z"
          />
        </svg>
        <svg className="device-status-battery" viewBox="0 0 28 14" width="25" height="12">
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
      </div>
    </div>
  )
}
