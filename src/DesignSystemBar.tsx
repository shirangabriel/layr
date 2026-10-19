import { FontPicker } from './FontPicker'
import type { MockupFontId } from './design-system/fonts'
import type { DesignSystemPack } from './design-system/types'

interface Props {
  designSystem: DesignSystemPack
  designSystems: DesignSystemPack[]
  onDesignSystemChange: (id: string) => void
  fontId: MockupFontId
  previewFontId: MockupFontId | null
  onFontCommit: (id: MockupFontId) => void
  onFontPreview: (id: MockupFontId | null) => void
  packDefaultFontLabel: string
}

export function DesignSystemBar({
  designSystem,
  designSystems,
  onDesignSystemChange,
  fontId,
  previewFontId,
  onFontCommit,
  onFontPreview,
  packDefaultFontLabel,
}: Props) {
  return (
    <div className="ds-bar">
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

      <FontPicker
        fontId={fontId}
        previewFontId={previewFontId}
        onCommit={onFontCommit}
        onPreview={onFontPreview}
        packDefaultFontLabel={packDefaultFontLabel}
      />
    </div>
  )
}
