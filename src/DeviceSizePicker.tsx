import type { TargetPlatform } from './projects/types'
import { DEVICE_PRESETS, devicesForTarget, targetPlatformOf } from './scene/devices'

interface Props {
  deviceId: string
  mixed?: boolean
  onChange: (deviceId: string) => void
  /** compact = screen toolbar; field = appearance bar */
  variant?: 'field' | 'compact'
  /** Filter presets to this target platform. */
  targetPlatform?: TargetPlatform
}

export function DeviceSizePicker({
  deviceId,
  mixed = false,
  onChange,
  variant = 'field',
  targetPlatform = 'mobile',
}: Props) {
  const presets = devicesForTarget(targetPlatform)
  const current = DEVICE_PRESETS.find((d) => d.id === deviceId)
  const value =
    current && targetPlatformOf(current) === targetPlatform
      ? deviceId
      : (presets[0]?.id ?? deviceId)

  if (variant === 'compact') {
    return (
      <label className="mobile-screen-device">
        <span className="visually-hidden">Device size</span>
        <select
          className="mobile-screen-device-select"
          value={value}
          aria-label="Device size for this screen"
          title="This screen only"
          onChange={(e) => onChange(e.target.value)}
        >
          {mixed && (
            <option value={value} disabled>
              Mixed sizes
            </option>
          )}
          {targetPlatform === 'mobile' ? (
            <>
              <optgroup label="iOS">
                {presets
                  .filter((d) => d.platform === 'ios')
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · {d.width}×{d.height}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Android">
                {presets
                  .filter((d) => d.platform === 'android')
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} · {d.width}×{d.height}
                    </option>
                  ))}
              </optgroup>
            </>
          ) : (
            presets.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {d.width}×{d.height}
              </option>
            ))
          )}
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
        value={value}
        aria-label="Screen size for all screens"
        title="Applies to all screens"
        onChange={(e) => onChange(e.target.value)}
      >
        {targetPlatform === 'mobile' ? (
          <>
            <optgroup label="iOS">
              {presets
                .filter((d) => d.platform === 'ios')
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · {d.width}×{d.height}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Android">
              {presets
                .filter((d) => d.platform === 'android')
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · {d.width}×{d.height}
                  </option>
                ))}
            </optgroup>
          </>
        ) : (
          presets.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} · {d.width}×{d.height}
            </option>
          ))
        )}
      </select>
    </label>
  )
}
