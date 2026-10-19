import type { MouseEvent } from 'react'
import type { UIElement } from '../scene/types'

interface Props {
  element: UIElement
  selected: boolean
  onSelect: (elementId: string) => void
}

export function ElementView({ element, selected, onSelect }: Props) {
  const select = (e: MouseEvent) => {
    e.stopPropagation()
    onSelect(element.id)
  }

  const ring = selected ? 'element-selected' : undefined

  if (element.type === 'label') {
    return (
      <div
        className={`el el-label ${ring ?? ''}`}
        style={{
          left: element.x,
          top: element.y,
          width: element.width,
          fontSize: element.fontSize ?? 16,
          fontWeight: element.fontWeight ?? 400,
          color: element.color ?? '#111',
          textAlign: element.align ?? 'left',
        }}
        onClick={select}
      >
        {element.text}
      </div>
    )
  }

  if (element.type === 'button') {
    return (
      <button
        type="button"
        className={`el el-button ${ring ?? ''}`}
        style={{
          left: element.x,
          top: element.y,
          width: element.width,
          height: element.height ?? 48,
          background: element.background ?? '#6C3CE1',
          color: element.color ?? '#fff',
          borderRadius: element.borderRadius ?? 12,
        }}
        onClick={select}
      >
        {element.label}
      </button>
    )
  }

  if (element.type === 'image') {
    return (
      <div
        className={`el el-image ${ring ?? ''} ${element.src ? '' : 'el-image-placeholder'}`}
        style={{
          left: element.x,
          top: element.y,
          width: element.width,
          height: element.height,
          borderRadius: element.borderRadius ?? 20,
          background: element.background ?? '#F0EEF8',
        }}
        onClick={select}
      >
        {element.src ? (
          <img
            src={element.src}
            alt={element.alt ?? ''}
            style={{ objectFit: element.objectFit ?? 'cover' }}
            draggable={false}
          />
        ) : (
          <span className="el-image-caption">{element.alt ?? 'Image'}</span>
        )}
      </div>
    )
  }

  // textfield
  return (
    <div
      className={`el el-textfield ${ring ?? ''}`}
      style={{
        left: element.x,
        top: element.y,
        width: element.width,
        height: element.height ?? 48,
        borderRadius: element.borderRadius ?? 10,
        borderColor: element.borderColor ?? '#D0D0D5',
        background: element.background ?? '#fff',
      }}
      onClick={select}
    >
      <span className="el-textfield-placeholder">
        {element.value || element.placeholder || ''}
      </span>
    </div>
  )
}
