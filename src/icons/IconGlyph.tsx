import {
  GLYPHS,
  isIconName,
  type GlyphPrimitive,
  type IconName,
} from './glyphs'

interface Props {
  name: IconName | string
  size?: number
  color?: string
  strokeWidth?: number
  className?: string
  title?: string
}

function GlyphShape({ shape }: { shape: GlyphPrimitive }) {
  switch (shape.tag) {
    case 'path':
      return <path d={shape.d} />
    case 'circle':
      return <circle cx={shape.cx} cy={shape.cy} r={shape.r} />
    case 'line':
      return (
        <line x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} />
      )
    case 'polyline':
      return <polyline points={shape.points} />
    case 'rect':
      return (
        <rect
          x={shape.x}
          y={shape.y}
          width={shape.width}
          height={shape.height}
          rx={shape.rx}
        />
      )
  }
}

/** Renders a curated outline glyph. Unknown names fall back to `help-circle`. */
export function IconGlyph({
  name,
  size = 24,
  color = 'currentColor',
  strokeWidth = 2,
  className,
  title,
}: Props) {
  const key: IconName = isIconName(name) ? name : 'help-circle'
  const shapes = GLYPHS[key]

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      {shapes.map((shape, i) => (
        <GlyphShape key={i} shape={shape} />
      ))}
    </svg>
  )
}
