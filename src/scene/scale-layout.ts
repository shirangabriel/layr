import type { UIElement } from './types'

function scaleFont(size: number | undefined, scale: number): number | undefined {
  if (size == null) return size
  return Math.max(10, Math.round(size * scale))
}

/**
 * Proportionally map elements from one frame size to another.
 * Positions/sizes use axis scales; fontSize uses the geometric mean so type
 * doesn’t stretch awkwardly.
 */
export function scaleElements(
  elements: UIElement[],
  from: { width: number; height: number },
  to: { width: number; height: number },
): UIElement[] {
  if (from.width === to.width && from.height === to.height) return elements
  if (from.width <= 0 || from.height <= 0) return elements

  const sx = to.width / from.width
  const sy = to.height / from.height
  const fontScale = Math.sqrt(sx * sy)

  return elements.map((el) => {
    const base = {
      ...el,
      x: Math.round(el.x * sx),
      y: Math.round(el.y * sy),
    }

    if (el.type === 'label') {
      return {
        ...base,
        width: el.width != null ? Math.round(el.width * sx) : el.width,
        fontSize: scaleFont(el.fontSize, fontScale),
      }
    }

    if (el.type === 'button' || el.type === 'textfield') {
      return {
        ...base,
        width: Math.round(el.width * sx),
        height: el.height != null ? Math.round(el.height * sy) : el.height,
      }
    }

    if (el.type === 'image') {
      return {
        ...base,
        width: Math.round(el.width * sx),
        height: Math.round(el.height * sy),
      }
    }

    if (el.type === 'icon') {
      const size = el.size ?? 24
      return {
        ...base,
        size: Math.max(12, Math.round(size * fontScale)),
      }
    }

    return base
  })
}
