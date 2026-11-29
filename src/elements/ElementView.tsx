import type { MouseEvent } from 'react'
import { useDesignSystem } from '../design-system/DesignSystemContext'
import { IconGlyph } from '../icons'
import type { UIElement } from '../scene/types'

interface Props {
  element: UIElement
  selected: boolean
  onSelect: (elementId: string) => void
  onContextMenu: (elementId: string, clientX: number, clientY: number) => void
}

export function ElementView({
  element,
  selected,
  onSelect,
  onContextMenu,
}: Props) {
  const { pack, fontFamily } = useDesignSystem()
  const { tokens: t } = pack

  const select = (e: MouseEvent) => {
    e.stopPropagation()
    onSelect(element.id)
  }

  const context = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    onSelect(element.id)
    onContextMenu(element.id, e.clientX, e.clientY)
  }

  const ring = selected ? 'element-selected' : undefined

  // Visuals come from the active design-system pack so switching systems
  // restyles the whole mockup. Scene JSON supplies content + layout.
  if (element.type === 'label') {
    const muted =
      element.color === '#6B6B70' ||
      element.color === '#6b6b70' ||
      element.color === '#9A9AA0'
    return (
      <div
        data-el-id={element.id}
        className={`el el-label ${ring ?? ''}`}
        style={{
          left: element.x,
          top: element.y,
          width: element.width,
          fontFamily,
          fontSize: element.fontSize ?? t.typography.labelFontSize,
          fontWeight: element.fontWeight ?? t.typography.labelFontWeight,
          color: muted ? t.color.onSurfaceVariant : t.color.onSurface,
          textAlign: element.align ?? 'left',
        }}
        onClick={select}
        onContextMenu={context}
      >
        {element.text}
      </div>
    )
  }

  if (element.type === 'pagination') {
    return (
      <div
        data-el-id={element.id}
        className={`el el-pagination ${ring ?? ''}`}
        role="img"
        aria-label={`Step ${element.current} of ${element.steps}`}
        style={{
          left: element.x,
          top: element.y,
          width: element.width,
          height: element.height,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        }}
        onClick={select}
        onContextMenu={context}
      >
        {Array.from({ length: element.steps }, (_, i) => (
          <span
            key={i}
            style={{
              display: 'block',
              width: i + 1 === element.current ? 24 : 8,
              height: 8,
              borderRadius: 999,
              background: t.color.primary,
              opacity: i + 1 === element.current ? 1 : 0.16,
            }}
          />
        ))}
      </div>
    )
  }

  if (element.type === 'button') {
    const secondary =
      element.background === 'transparent' ||
      element.background === '#F2F2F4' ||
      element.background === '#f2f2f4'
    const btnBorder = t.button.borderWidth
    const outlined = secondary && btnBorder > 0
    return (
      <button
        type="button"
        data-el-id={element.id}
        className={`el el-button ${ring ?? ''}`}
        style={{
          left: element.x,
          top: element.y,
          width: element.width,
          height: element.height ?? t.button.height,
          fontFamily,
          fontSize: t.typography.buttonFontSize,
          fontWeight: t.typography.buttonFontWeight,
          background: secondary
            ? element.background === 'transparent' || outlined
              ? 'transparent'
              : t.color.fieldBackground
            : t.color.primary,
          color: secondary
            ? outlined
              ? t.color.onSurface
              : t.color.onSurfaceVariant
            : t.color.onPrimary,
          borderRadius: t.radius.button,
          borderWidth: outlined ? btnBorder : 0,
          borderStyle: outlined ? 'solid' : 'none',
          borderColor: outlined ? t.color.outline : 'transparent',
        }}
        onClick={select}
        onContextMenu={context}
      >
        {element.label}
      </button>
    )
  }

  if (element.type === 'image') {
    return (
      <div
        data-el-id={element.id}
        className={`el el-image ${ring ?? ''} ${element.src ? '' : 'el-image-placeholder'}`}
        style={{
          left: element.x,
          top: element.y,
          width: element.width,
          height: element.height,
          borderRadius: t.radius.image,
          background: t.color.imagePlaceholder,
          borderColor: t.color.imagePlaceholderBorder,
        }}
        onClick={select}
        onContextMenu={context}
      >
        {element.src ? (
          <img
            src={element.src}
            alt={element.alt ?? ''}
            style={{ objectFit: element.objectFit ?? 'cover' }}
            draggable={false}
          />
        ) : (
          <span
            className="el-image-caption"
            style={{ color: t.color.imageCaption, fontFamily }}
          >
            {element.alt ?? 'Image'}
          </span>
        )}
      </div>
    )
  }

  if (element.type === 'icon') {
    const size = element.size ?? 24
    return (
      <div
        data-el-id={element.id}
        className={`el el-icon ${ring ?? ''}`}
        style={{
          left: element.x,
          top: element.y,
          width: size,
          height: size,
          color: element.color ?? t.color.onSurface,
        }}
        onClick={select}
        onContextMenu={context}
      >
        <IconGlyph
          name={element.name}
          size={size}
          color={element.color ?? t.color.onSurface}
          strokeWidth={element.strokeWidth ?? 2}
          title={element.name}
        />
      </div>
    )
  }

  return (
    <div
      data-el-id={element.id}
      className={`el el-textfield ${ring ?? ''}`}
      style={{
        left: element.x,
        top: element.y,
        width: element.width,
        height: element.height ?? t.field.height,
        borderRadius: t.radius.field,
        borderWidth: t.field.borderWidth,
        borderStyle: t.field.borderWidth > 0 ? 'solid' : 'none',
        borderColor: t.color.outline,
        background: t.color.fieldBackground,
        fontFamily,
        boxShadow:
          t.field.borderWidth === 0
            ? `inset 0 -1px 0 ${t.color.outline}`
            : undefined,
      }}
      onClick={select}
      onContextMenu={context}
    >
      <span
        className="el-textfield-placeholder"
        style={{
          color: t.color.placeholder,
          fontSize: t.typography.fieldFontSize,
          fontFamily,
        }}
      >
        {element.value || element.placeholder || ''}
      </span>
    </div>
  )
}
