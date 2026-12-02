/**
 * Wireframe fidelity: rough, hand-drawn sketches (Balsamiq / Excalidraw feel).
 * Deliberately unfinished-looking so reviews stay on structure and flow.
 *
 * Layout is identical to hi-fi (shared flex/grid placement); only the visuals
 * differ. Strokes come from rough.js, seeded per node id so a sketch is stable
 * across re-renders instead of jittering.
 */
import type { CSSProperties, ReactNode } from 'react'
import { IconGlyph } from '../../icons'
import type { Align, Justify, TextRole, TreeNode } from '../../scene/tree/types'
import { Check, Rough, Toggle } from './SketchParts'
import { renderSketchMore } from './sketch-more'
import {
  HATCH,
  PENCIL,
  SKETCH_FONT,
  SKETCH_INK,
  SKETCH_MARKER,
  SKETCH_PAPER,
  SOLID,
  box,
  crossedBox,
  crossedCircle,
  hLine,
  host,
  pill,
  type Draw,
} from './sketch-tokens'
import { ALIGN, JUSTIFY, fieldTextFlow, iconSize, padding, space, stackScroll, type Ctx, type Frame, type Kids, type ParentKind } from './shared'






const TEXT_SIZE: Record<TextRole, { size: number; weight: number }> = {
  display: { size: 34, weight: 700 },
  title: { size: 27, weight: 700 },
  headline: { size: 20, weight: 700 },
  body: { size: 16, weight: 400 },
  label: { size: 14, weight: 400 },
  caption: { size: 12, weight: 400 },
}
const ink = (role: TextRole, extra: CSSProperties = {}): CSSProperties => ({
  fontFamily: SKETCH_FONT,
  fontSize: TEXT_SIZE[role].size,
  fontWeight: TEXT_SIZE[role].weight,
  lineHeight: 1.3,
  ...extra,
})




export function renderSketch(n: TreeNode, ctx: Ctx, frame: Frame, kids: Kids, parent: ParentKind): ReactNode {
  const p = n as TreeNode & Record<string, any>
  const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d)
  const id = n.id
  const layer = (sig: string, draw: Draw) => <Rough key="sketch" id={id} sig={sig} draw={draw} />

  switch (n.component) {
    case 'Stack': {
      const row = p.direction === 'row'
      const filled = p.surface === 'primary' || p.surface === 'muted'
      return frame(
        <>
          {filled && layer(`stack-${p.surface}`, box(p.surface === 'primary' ? HATCH : { stroke: PENCIL, strokeLineDash: [4, 4] }))}
          {kids(row ? 'row' : 'column')}
        </>,
        host({
          display: 'flex',
          flexDirection: row ? 'row' : 'column',
          gap: space(p.gap),
          padding: padding(p.padding),
          alignItems: ALIGN[(p.align as Align) ?? (row ? 'center' : 'stretch')],
          justifyContent: JUSTIFY[(p.justify as Justify) ?? 'start'],
          flexWrap: p.wrap ? 'wrap' : undefined,
          ...stackScroll(p.scroll, ctx),
        }),
        'sketch-host',
      )
    }
    case 'Grid': {
      const cols = typeof p.columns === 'number' ? p.columns : ctx.gridColumns
      return frame(kids('grid'), { display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: space(p.gap, 'md'), padding: padding(p.padding) })
    }
    case 'Card': {
      const row = p.direction === 'row'
      const selected = p.surface === 'primary'
      return frame(
        <>
          {layer(`card-${selected}`, box(selected ? { strokeWidth: 2.4 } : {}))}
          {selected && <span className="sketch-tick" style={{ color: SKETCH_MARKER }}>✓</span>}
          {kids(row ? 'row' : 'column')}
        </>,
        host({
          display: 'flex',
          flexDirection: row ? 'row' : 'column',
          alignItems: row ? 'center' : 'stretch',
          gap: space(p.gap, 'sm'),
          padding: padding(p.padding, 'md'),
        }),
        'sketch-host',
      )
    }
    case 'List':
      return frame(
        kids('column', p.dividers !== false ? (key) => <span key={key} style={host({ height: 6 })}><Rough id={key} sig="div" draw={hLine({ stroke: PENCIL, strokeWidth: 1 })} /></span> : undefined),
        { display: 'flex', flexDirection: 'column' },
      )
    case 'Overlay':
      return frame(kids('overlay'), { position: 'relative', display: 'flex', flexDirection: 'column' })
    case 'Divider':
      return frame(layer('divider', parent === 'row' ? (g, _w, h, o) => [g.line(3, 2, 3, h - 2, { ...o, stroke: PENCIL })] : hLine({ stroke: PENCIL })), host(parent === 'row' ? { width: 6, alignSelf: 'stretch' } : { height: 8 }))
    case 'Spacer': {
      const size = space(p.size)
      return frame(null, n.layout?.grow ? {} : parent === 'row' ? { width: size } : { height: size })
    }

    case 'Text': {
      const role = (p.role as TextRole) ?? 'body'
      const lines = typeof p.maxLines === 'number' ? p.maxLines : 0
      return frame(str(p.text), {
        ...ink(role),
        color: p.tone === 'muted' || role === 'caption' ? PENCIL : p.tone === 'primary' ? SKETCH_MARKER : SKETCH_INK,
        textAlign: p.align === 'center' ? 'center' : p.align === 'end' ? 'right' : 'left',
        whiteSpace: 'pre-line',
        ...(lines ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : {}),
      })
    }
    case 'Icon': {
      const size = iconSize(p.size)
      return frame(<IconGlyph name={str(p.name, 'help-circle')} size={size} color={SKETCH_INK} strokeWidth={2.2} />, { width: size, height: size, display: 'flex' })
    }
    case 'Image': {
      const aspect = typeof p.aspect === 'string' ? p.aspect.replace(':', ' / ') : undefined
      const circle = p.shape === 'circle'
      return frame(
        <>
          {layer(`img-${circle}`, circle ? crossedCircle : crossedBox)}
          <span style={ink('label', { color: PENCIL, background: SKETCH_PAPER, padding: '0 6px', position: 'relative' })}>{str(p.alt, 'Image')}</span>
        </>,
        host({
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          aspectRatio: typeof p.height === 'number' ? undefined : (aspect ?? '16 / 9'),
          height: typeof p.height === 'number' ? p.height : undefined,
          width: typeof p.width === 'number' ? p.width : undefined,
        }),
        'sketch-host',
      )
    }
    case 'Avatar': {
      const size = { sm: 32, md: 40, lg: 56 }[str(p.size, 'md') as 'sm'] ?? 40
      const initials = str(p.name, '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
      return frame(
        <>
          {layer('avatar', (g, w, h, o) => [g.circle(w / 2, h / 2, Math.min(w, h) - 4, o)])}
          <span style={ink('label', { fontWeight: 700 })}>{initials}</span>
        </>,
        host({ width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }),
        'sketch-host',
      )
    }
    case 'Badge':
      return frame(
        <>
          {layer('badge', pill({ strokeWidth: 1.1 }))}
          <span style={ink('caption', { fontWeight: 700 })}>{str(p.text)}</span>
        </>,
        host({ alignSelf: 'flex-start', padding: '2px 10px' }),
        'sketch-host',
      )

    case 'Button': {
      const variant = str(p.variant, 'primary')
      const h = { sm: 36, md: 46, lg: 54 }[str(p.size, 'md') as 'md'] ?? 46
      const primary = variant === 'primary'
      const icon = p.icon ? <IconGlyph name={str(p.icon)} size={18} color="currentColor" strokeWidth={2.2} /> : null
      const end = p.iconPosition === 'end'
      if (variant === 'tertiary') {
        return frame(
          <span style={ink('body', { textDecoration: 'underline', textDecorationStyle: 'wavy', textUnderlineOffset: 4, display: 'flex', gap: 6, alignItems: 'center' })}>
            {!end && icon}
            {str(p.label, 'Button')}
            {end && icon}
          </span>,
          { height: h, display: 'flex', alignItems: 'center', justifyContent: 'center' },
        )
      }
      return frame(
        <>
          {layer(`btn-${variant}`, box(primary ? SOLID : variant === 'danger' ? { strokeWidth: 2.6 } : {}))}
          {!end && icon}
          <span>{str(p.label, 'Button')}</span>
          {end && icon}
        </>,
        host({
          height: h,
          padding: '0 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          ...ink('body', { fontWeight: 700 }),
          color: primary ? SKETCH_PAPER : SKETCH_INK,
          whiteSpace: 'nowrap',
          opacity: p.disabled ? 0.4 : 1,
        }),
        'sketch-host',
      )
    }
    case 'IconButton': {
      const variant = str(p.variant, 'tertiary')
      return frame(
        <>
          {variant !== 'tertiary' && layer(`ib-${variant}`, (g, w, h, o) => [g.circle(w / 2, h / 2, Math.min(w, h) - 4, { ...o, ...(variant === 'primary' ? SOLID : {}) })])}
          <IconGlyph name={str(p.icon, 'more-horizontal')} size={22} color={variant === 'primary' ? SKETCH_PAPER : SKETCH_INK} strokeWidth={2.2} />
        </>,
        host({ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }),
        'sketch-host',
      )
    }
    case 'TextField': {
      const kind = str(p.kind, 'text')
      const multiline = kind === 'multiline'
      const error = str(p.error)
      const trailing = str(p.trailingIcon) || (kind === 'password' ? 'eye' : '')
      const leading = str(p.leadingIcon) || (kind === 'search' ? 'search' : '')
      const value = str(p.value)
      const shown = value ? (kind === 'password' ? '•'.repeat(Math.min(value.length, 12)) : value) : str(p.placeholder)
      return frame(
        <>
          {p.label ? <span style={ink('label', { fontWeight: 700 })}>{str(p.label)}</span> : null}
          <div className="sketch-host" style={host({ ...(multiline ? { minHeight: 96 } : { height: 46 }), display: 'flex', alignItems: multiline ? 'flex-start' : 'center', gap: 8, padding: multiline ? '10px 14px' : '0 14px' })}>
            <Rough id={id} sig={`field-${kind}-${Boolean(error)}`} draw={kind === 'search' ? pill() : box(error ? { stroke: '#C2410C', strokeWidth: 2 } : {})} />
            {leading && <IconGlyph name={leading} size={18} color={PENCIL} strokeWidth={2.2} />}
            <span style={ink('body', { flex: 1, color: value ? SKETCH_INK : PENCIL, ...fieldTextFlow(multiline) })}>{shown}</span>
            {trailing && <IconGlyph name={trailing} size={20} color={PENCIL} strokeWidth={2.2} />}
          </div>
          {error || p.helper ? <span style={ink('caption', { color: error ? '#C2410C' : PENCIL })}>{error || str(p.helper)}</span> : null}
        </>,
        { display: 'flex', flexDirection: 'column', gap: 6 },
      )
    }
    case 'Checkbox':
    case 'Radio':
    case 'Switch': {
      const on = Boolean(p.checked)
      const label = <span style={ink('body', { flex: n.component === 'Switch' ? 1 : undefined })}>{str(p.label)}</span>
      const control =
        n.component === 'Switch' ? (
          <Toggle id={id} on={on} />
        ) : n.component === 'Checkbox' ? (
          <Check id={id} on={on} />
        ) : (
          <span style={host({ width: 22, height: 22, flexShrink: 0 })}>
            <Rough id={id} sig={`radio-${on}`} draw={(g, w, h, o) => [g.circle(w / 2, h / 2, w - 4, o), ...(on ? [g.circle(w / 2, h / 2, 9, { ...o, ...SOLID, stroke: SKETCH_MARKER, fill: SKETCH_MARKER })] : [])]} />
          </span>
        )
      return frame(n.component === 'Switch' ? <>{label}{control}</> : <>{control}{label}</>, { display: 'flex', alignItems: 'center', gap: 12, minHeight: 44 })
    }
    case 'Select':
      return frame(
        <>
          {p.label ? <span style={ink('label', { fontWeight: 700 })}>{str(p.label)}</span> : null}
          <div className="sketch-host" style={host({ height: 46, display: 'flex', alignItems: 'center', padding: '0 14px', gap: 8 })}>
            <Rough id={id} sig="select" draw={box()} />
            <span style={ink('body', { flex: 1, color: p.value ? SKETCH_INK : PENCIL })}>{str(p.value) || str(p.placeholder, 'Select…')}</span>
            <IconGlyph name="chevron-down" size={18} color={SKETCH_INK} strokeWidth={2.2} />
          </div>
        </>,
        { display: 'flex', flexDirection: 'column', gap: 6 },
      )
    case 'Slider': {
      const v = Math.max(0, Math.min(100, Number(p.value ?? 50))) / 100
      return frame(
        <>
          {p.label ? <span style={ink('label', { fontWeight: 700 })}>{str(p.label)}</span> : null}
          <div style={host({ height: 26 })}>
            <Rough id={id} sig={`slider-${v}`} draw={(g, w, h, o) => [g.line(4, h / 2, w - 4, h / 2, o), g.line(4, h / 2, 4 + (w - 8) * v, h / 2, { ...o, strokeWidth: 3.2 }), g.circle(4 + (w - 8) * v, h / 2, 18, { ...o, fill: SKETCH_PAPER, fillStyle: 'solid' })]} />
          </div>
        </>,
        { display: 'flex', flexDirection: 'column', gap: 6 },
      )
    }
    case 'SegmentedControl': {
      const options: string[] = Array.isArray(p.options) ? p.options.map(String) : []
      const sel = Number(p.selected ?? 0)
      return frame(
        <>
          {layer(`seg-${options.length}-${sel}`, (g, w, h, o) => {
            const seg = (w - 4) / Math.max(1, options.length)
            return [
              g.rectangle(2, 2, w - 4, h - 4, o),
              ...options.slice(1).map((_, i) => g.line(2 + seg * (i + 1), 4, 2 + seg * (i + 1), h - 4, { ...o, stroke: PENCIL, strokeWidth: 1 })),
              g.rectangle(2 + seg * sel + 3, 5, seg - 6, h - 10, { ...o, ...HATCH, stroke: 'none', fill: `${SKETCH_MARKER}55`, hachureGap: 7 }),
            ]
          })}
          {options.map((opt, i) => (
            <span key={i} style={ink('label', { flex: 1, textAlign: 'center', fontWeight: i === sel ? 700 : 400, position: 'relative' })}>{opt}</span>
          ))}
        </>,
        host({ display: 'flex', alignItems: 'center', height: 40 }),
        'sketch-host',
      )
    }

    case 'TopBar': {
      const trailing: string[] = Array.isArray(p.trailing) ? p.trailing.map(String) : p.trailing ? [String(p.trailing)] : []
      const icon = (name: string, key: string) => (
        <span key={key} style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <IconGlyph name={name} size={22} color={SKETCH_INK} strokeWidth={2.2} />
        </span>
      )
      return frame(
        <>
          <div style={{ height: 44, display: 'flex', alignItems: 'center' }}>
            <div style={{ flex: 1, display: 'flex' }}>{p.leading ? icon(str(p.leading), 'lead') : null}</div>
            {!p.large && <span style={ink('headline', { fontSize: 18, whiteSpace: 'nowrap' })}>{str(p.title)}</span>}
            <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}>{trailing.map((t, i) => icon(t, `t${i}`))}</div>
          </div>
          {p.large ? <span style={ink('title', { padding: '0 16px 8px' })}>{str(p.title)}</span> : null}
        </>,
        { display: 'flex', flexDirection: 'column', padding: '0 4px' },
      )
    }
    case 'TabBar': {
      const items: { icon?: string; label?: string }[] = Array.isArray(p.items) ? p.items : []
      const sel = Number(p.selected ?? 0)
      return frame(
        <>
          {layer('tabbar', (g, w, _h, o) => [g.line(2, 2, w - 2, 2, o)])}
          {items.map((it, i) => (
            <span key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, color: i === sel ? SKETCH_MARKER : SKETCH_INK, position: 'relative' }}>
              <IconGlyph name={it.icon ?? 'help-circle'} size={24} color="currentColor" strokeWidth={i === sel ? 2.6 : 2} />
              <span style={ink('caption', { fontWeight: i === sel ? 700 : 400 })}>{it.label ?? ''}</span>
            </span>
          ))}
        </>,
        host({ display: 'flex', padding: '10px 0 6px' }),
        'sketch-host',
      )
    }
    case 'Tabs': {
      const items: string[] = Array.isArray(p.items) ? p.items.map(String) : []
      const sel = Number(p.selected ?? 0)
      return frame(
        <>
          {layer(`tabs-${items.length}-${sel}`, (g, w, h, o) => {
            const seg = w / Math.max(1, items.length)
            return [g.line(2, h - 2, w - 2, h - 2, { ...o, stroke: PENCIL, strokeWidth: 1 }), g.line(seg * sel + 8, h - 3, seg * (sel + 1) - 8, h - 3, { ...o, strokeWidth: 3, stroke: SKETCH_MARKER })]
          })}
          {items.map((it, i) => (
            <span key={i} style={ink('label', { flex: 1, textAlign: 'center', padding: '10px 0', fontWeight: i === sel ? 700 : 400, position: 'relative' })}>{it}</span>
          ))}
        </>,
        host({ display: 'flex' }),
        'sketch-host',
      )
    }
    case 'Link':
      return frame(str(p.text, 'Link'), {
        ...ink('label'),
        color: SKETCH_MARKER,
        textDecoration: 'underline',
        textUnderlineOffset: 3,
        textAlign: p.align === 'center' ? 'center' : p.align === 'end' ? 'right' : 'left',
      })
    case 'ListItem': {
      const trailing = str(p.trailing)
      const on = Boolean(p.checked)
      const trail =
        trailing === 'chevron' ? <IconGlyph name="chevron-right" size={20} color={SKETCH_INK} strokeWidth={2.2} />
        : trailing === 'checkbox' ? <Check id={`${id}/check`} on={on} />
        : trailing === 'switch' ? <Toggle id={`${id}/toggle`} on={on} />
        : trailing ? <span style={ink('label', { color: PENCIL })}>{trailing}</span>
        : null
      return frame(
        <>
          {p.leading ? (
            <span className="sketch-host" style={host({ width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 })}>
              <Rough id={`${id}/lead`} sig="lead" draw={box()} />
              <IconGlyph name={str(p.leading)} size={20} color={SKETCH_INK} strokeWidth={2.2} />
            </span>
          ) : null}
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <span style={ink('body', { fontWeight: 700 })}>{str(p.title)}</span>
            {p.subtitle ? <span style={ink('caption', { color: PENCIL, fontSize: 13 })}>{str(p.subtitle)}</span> : null}
          </span>
          {trail}
        </>,
        { display: 'flex', alignItems: 'center', gap: 14, minHeight: 56, padding: '6px 0' },
      )
    }

    case 'ProgressBar': {
      const v = Math.max(0, Math.min(1, Number(p.value ?? 0)))
      return frame(
        <>
          {p.label ? <span style={ink('label', { fontWeight: 700 })}>{str(p.label)}</span> : null}
          <div style={host({ height: 16 })}>
            <Rough id={id} sig={`pb-${v}`} draw={(g, w, h, o) => [g.rectangle(2, 2, w - 4, h - 4, o), ...(v > 0 ? [g.rectangle(4, 4, (w - 8) * v, h - 8, { ...o, ...HATCH, stroke: 'none', hachureGap: 4 })] : [])]} />
          </div>
        </>,
        { display: 'flex', flexDirection: 'column', gap: 6 },
      )
    }
    case 'ProgressRing': {
      const v = Math.max(0, Math.min(1, Number(p.value ?? 0)))
      const size = { sm: 48, md: 96, lg: 160 }[str(p.size, 'md') as 'md'] ?? 96
      return frame(
        <>
          {layer(`ring-${v}`, (g, w, h, o) => [
            g.circle(w / 2, h / 2, w - 8, { ...o, stroke: PENCIL, strokeWidth: 1 }),
            ...(v > 0 ? [g.arc(w / 2, h / 2, w - 8, h - 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v, false, { ...o, strokeWidth: 4 })] : []),
          ])}
          {p.label ? <span style={ink(size >= 120 ? 'headline' : 'label', { position: 'relative', textAlign: 'center', padding: 12 })}>{str(p.label)}</span> : null}
        </>,
        host({ width: size, height: size, alignSelf: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' }),
        'sketch-host',
      )
    }
    case 'Pagination': {
      const steps = Number(p.steps ?? 3)
      const cur = Number(p.current ?? 1)
      return frame(
        <span style={host({ width: steps * 18, height: 14 })}>
          <Rough id={id} sig={`dots-${steps}-${cur}`} draw={(g, _w, h, o) => Array.from({ length: steps }, (_, i) => g.circle(9 + i * 18, h / 2, 10, { ...o, roughness: 0.4, strokeWidth: 1.2, ...(i + 1 === cur ? SOLID : {}) }))} />
        </span>,
        { display: 'flex', justifyContent: 'center', padding: '6px 0' },
      )
    }
  }
  const more = renderSketchMore(n, ctx, frame, kids)
  if (more !== undefined) return more
  return frame(<span style={ink('caption')}>?? {String(n.component)}</span>, { padding: 8, outline: `1px dashed ${PENCIL}` })
}
