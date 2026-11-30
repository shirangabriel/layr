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

const ASSET_PREFIX = 'asset:'

/** URL for an image source: `asset:<name>` → the active project's asset; anything else unchanged. */
export function assetUrl(src: string): string {
  return src.startsWith(ASSET_PREFIX) ? `/api/v1/assets/${encodeURIComponent(src.slice(ASSET_PREFIX.length))}` : src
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
  // A project SVG (`asset:logo.svg`): drawn as a mask so it takes the icon colour like built-in glyphs.
  // Only SVGs work as glyphs (a photo would mask to a solid square); others fall back to help-circle (lint flags them).
  if (name.startsWith(ASSET_PREFIX) && /\.svg$/i.test(name)) {
    const url = `url("${assetUrl(name)}")`
    return (
      <span
        className={className}
        role={title ? 'img' : undefined}
        aria-label={title}
        aria-hidden={title ? undefined : true}
        style={{
          display: 'inline-block',
          flexShrink: 0,
          width: size,
          height: size,
          backgroundColor: color,
          maskImage: url,
          WebkitMaskImage: url,
          maskSize: 'contain',
          WebkitMaskSize: 'contain',
          maskRepeat: 'no-repeat',
          WebkitMaskRepeat: 'no-repeat',
          maskPosition: 'center',
          WebkitMaskPosition: 'center',
        }}
      />
    )
  }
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
