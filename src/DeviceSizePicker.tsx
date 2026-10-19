import { DEVICE_PRESETS } from './scene/devices'

interface Props {
  deviceId: string
  mixed?: boolean
  onChange: (deviceId: string) => void
  /** compact = screen toolbar; field = appearance bar */
  variant?: 'field' | 'compact'
}

export function DeviceSizePicker({
  deviceId,
  mixed = false,
  onChange,
  variant = 'field',
}: Props) {
  if (variant === 'compact') {
    return (
      <label className="mobile-screen-device">
        <span className="visually-hidden">Device size</span>
        <select
          className="mobile-screen-device-select"
          value={deviceId}
          aria-label="Device size for this screen"
          title="This screen only"
          onChange={(e) => onChange(e.target.value)}
        >
          {mixed && (
            <option value={deviceId} disabled>
              Mixed sizes
            </option>
          )}
          <optgroup label="iOS">
            {DEVICE_PRESETS.filter((d) => d.platform === 'ios').map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {d.width}×{d.height}
              </option>
            ))}
          </optgroup>
          <optgroup label="Android">
            {DEVICE_PRESETS.filter((d) => d.platform === 'android').map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {d.width}×{d.height}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
    )
  }

  return (
    <label className="ds-field">
      <span className="ds-field-label">
        Screen size{mixed ? ' · mixed' : ''}
      </span>
      <select
        className="ds-select ds-select-device"
        value={deviceId}
        aria-label="Screen size for all screens"
        title="Applies to all screens"
        onChange={(e) => onChange(e.target.value)}
      >
        <optgroup label="iOS">
          {DEVICE_PRESETS.filter((d) => d.platform === 'ios').map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} · {d.width}×{d.height}
            </option>
          ))}
        </optgroup>
        <optgroup label="Android">
          {DEVICE_PRESETS.filter((d) => d.platform === 'android').map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} · {d.width}×{d.height}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  )
}
