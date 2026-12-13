import { DeviceSizePicker } from './DeviceSizePicker'
import { FontPicker } from './FontPicker'
import { PrimaryColorPicker } from './PrimaryColorPicker'
import { SideSection } from './SideSection'
import type { MockupFontId } from './design-system/fonts'
import type { DesignSystemPack, PrimarySwatch } from './design-system/types'
import type { Fidelity, TargetPlatform } from './projects/types'

const PLATFORM_LABEL: Record<TargetPlatform, string> = {
  mobile: 'Mobile',
  web: 'Web',
  desktop: 'Desktop',
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  designSystem: DesignSystemPack
  designSystems: DesignSystemPack[]
  onDesignSystemChange: (id: string) => void
  primaryColor: string
  primaryIsDefault?: boolean
  recommendedPrimaries: PrimarySwatch[]
  onPrimaryChange: (hex: string | null) => void
  deviceId: string
  deviceMixed?: boolean
  onDeviceChange: (deviceId: string) => void
  fontId: MockupFontId
  previewFontId: MockupFontId | null
  onFontCommit: (id: MockupFontId) => void
  onFontPreview: (id: MockupFontId | null) => void
  packDefaultFontLabel: string
  platforms?: TargetPlatform[]
  activePlatform?: TargetPlatform
  onActivePlatformChange?: (platform: TargetPlatform) => void
  fidelity?: Fidelity
  onFidelityChange?: (fidelity: Fidelity) => void
  /** `bar`: floating over the canvas (panel hidden). `panel`: pinned at the top of the left panel. */
  layout?: 'bar' | 'panel'
  /** Panel layout: the Design section is collapsed (the summary stays in its header). */
  collapsed?: boolean
  onToggleCollapsed?: () => void
}

export function DesignSystemBar({
  open,
  onOpenChange,
  designSystem,
  designSystems,
  onDesignSystemChange,
  primaryColor,
  primaryIsDefault = false,
  recommendedPrimaries,
  onPrimaryChange,
  deviceId,
  deviceMixed = false,
  onDeviceChange,
  fontId,
  previewFontId,
  onFontCommit,
  onFontPreview,
  packDefaultFontLabel,
  platforms = ['mobile'],
  activePlatform = 'mobile',
  onActivePlatformChange,
  fidelity = 'hifi',
  onFidelityChange,
  layout = 'bar',
  collapsed = false,
  onToggleCollapsed,
}: Props) {
  const sketching = fidelity === 'wireframe'
  const panel = layout === 'panel'
  if (!panel && !open) {
    return (
      <button
        type="button"
        className="ds-bar-collapsed"
        onClick={() => onOpenChange(true)}
        title="Show appearance"
        aria-label="Show appearance controls"
      >
        <span
          className="ds-bar-collapsed-swatch"
          style={{ background: primaryColor }}
          aria-hidden
        />
        <span className="ds-bar-collapsed-label">Appearance</span>
      </button>
    )
  }

  const fidelityField = (
    <>
      {onFidelityChange && (
        <div className="ds-field">
          <span className="ds-field-label">Fidelity</span>
          <div className="ds-platform-switch" role="group" aria-label="Fidelity">
            {(['wireframe', 'hifi'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`ds-platform-btn ${f === fidelity ? 'is-active' : ''}`}
                aria-pressed={f === fidelity}
                title={f === 'wireframe' ? 'Rough sketch: structure and flow' : 'Rendered with the design system'}
                onClick={() => onFidelityChange(f)}
              >
                {f === 'wireframe' ? 'Wireframe' : 'Hi-fi'}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
  const platformField = (
    <>
      {platforms.length > 1 && onActivePlatformChange && (
        <div className="ds-field">
          <span className="ds-field-label">Platform</span>
          <div
            className="ds-platform-switch"
            role="group"
            aria-label="Active platform"
          >
            {platforms.map((p) => (
              <button
                key={p}
                type="button"
                className={`ds-platform-btn ${p === activePlatform ? 'is-active' : ''}`}
                aria-pressed={p === activePlatform}
                onClick={() => onActivePlatformChange(p)}
              >
                {PLATFORM_LABEL[p]}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
  const themeFields = (
    <>
      <div
        className={`ds-hifi-group ${sketching ? 'is-dimmed' : ''}`}
        title={sketching ? 'Applies in Hi-fi. Still remembered while wireframing.' : undefined}
      >
      <label className="ds-field">
        <span className="ds-field-label">Design system</span>
        <select
          className="ds-select"
          value={designSystem.id}
          onChange={(e) => onDesignSystemChange(e.target.value)}
          aria-label="Design system"
        >
          {designSystems.map((pack) => (
            <option key={pack.id} value={pack.id}>
              {pack.name}
            </option>
          ))}
        </select>
      </label>

      <PrimaryColorPicker
        primaryColor={primaryColor}
        isDefault={primaryIsDefault}
        swatches={recommendedPrimaries}
        onChange={onPrimaryChange}
      />


      <FontPicker
        fontId={fontId}
        previewFontId={previewFontId}
        onCommit={onFontCommit}
        onPreview={onFontPreview}
        packDefaultFontLabel={packDefaultFontLabel}
      />
      </div>
      <DeviceSizePicker
        deviceId={deviceId}
        mixed={deviceMixed}
        onChange={onDeviceChange}
        targetPlatform={activePlatform}
      />
    </>
  )

  if (panel) {
    return (
      <div className="design-pinned">
        {platformField}
        <SideSection
          title="Design"
          collapsed={collapsed}
          onToggle={() => onToggleCollapsed?.()}
          className="design-section"
          actions={
            collapsed && (
              <button type="button" className="design-summary" onClick={() => onToggleCollapsed?.()} title="Show design settings">
                <span className="ds-bar-collapsed-swatch" style={{ background: primaryColor }} aria-hidden />
                {sketching ? 'Wireframe' : designSystem.name}
              </button>
            )
          }
        >
          <div className="ds-panel">
            {fidelityField}
            {themeFields}
          </div>
        </SideSection>
      </div>
    )
  }

  return (
    <div className="ds-bar" role="toolbar" aria-label="Appearance">
      {fidelityField}
      {platformField}
      {themeFields}
      <button
        type="button"
        className="ds-bar-collapse"
        onClick={() => onOpenChange(false)}
        title="Collapse appearance"
        aria-label="Collapse appearance controls"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
          <path
            fill="currentColor"
            d="M3.2 10.7a.75.75 0 0 0 1.06 0L8 6.96l3.74 3.74a.75.75 0 1 0 1.06-1.06L8.53 5.37a.75.75 0 0 0-1.06 0L3.2 9.64a.75.75 0 0 0 0 1.06z"
          />
        </svg>
      </button>
    </div>
  )
}
