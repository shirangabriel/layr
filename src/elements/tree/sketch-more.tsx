/** Wireframe sketches for the second wave of primitives (see hifi-more.tsx). */
import type { CSSProperties, ReactNode } from 'react'
import { IconGlyph } from '../../icons'
import type { TreeNode } from '../../scene/tree/types'
import { Rough } from './SketchParts'
import { HATCH, PENCIL, SKETCH_FONT, SKETCH_INK, SKETCH_PAPER, SOLID, box, crossedBox, host, pill, type Draw } from './sketch-tokens'
import { padding, paddingY, space, type Ctx, type Frame, type Kids } from './shared'

const ink = (size: number, extra: CSSProperties = {}): CSSProperties => ({ fontFamily: SKETCH_FONT, fontSize: size, lineHeight: 1.3, ...extra })

export function renderSketchMore(n: TreeNode, ctx: Ctx, frame: Frame, kids: Kids): ReactNode | undefined {
  const p = n as TreeNode & Record<string, any>
  const str = (v: unknown, d = '') => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : d)
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const id = n.id
  const layer = (sig: string, draw: Draw) => <Rough key="sketch" id={id} sig={sig} draw={draw} />

  switch (n.component) {
    case 'BottomSheet':
    case 'Dialog':
      return frame(
        <>
          {layer(n.component, box({ strokeWidth: 2, fill: SKETCH_PAPER, fillStyle: 'solid' }))}
          {n.component === 'BottomSheet' && p.handle !== false && <span style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, background: PENCIL }} />}
          {p.title ? <span style={ink(20, { fontWeight: 700 })}>{str(p.title)}</span> : null}
          {p.text ? <span style={ink(15)}>{str(p.text)}</span> : null}
          {kids('column')}
        </>,
        host({
          display: 'flex',
          flexDirection: 'column',
          gap: space(p.gap, 'md'),
          padding: padding(p.padding, 'lg'),
          ...(n.component === 'BottomSheet' ? { paddingBottom: paddingY(p.padding, 'lg') + (ctx.sheetInsetBottom ?? 0) } : {}),
          width: n.component === 'Dialog' ? '100%' : undefined,
          maxWidth: n.component === 'Dialog' ? 360 : undefined,
        }),
        'sketch-host',
      )
    case 'Snackbar':
      return frame(
        <>
          {layer('snack', box(SOLID))}
          <span style={ink(15, { flex: 1, color: SKETCH_PAPER })}>{str(p.text, 'Saved')}</span>
          {p.actionLabel ? <span style={ink(15, { color: SKETCH_PAPER, textDecoration: 'underline' })}>{str(p.actionLabel)}</span> : null}
        </>,
        host({ display: 'flex', alignItems: 'center', gap: 16, minHeight: 48, padding: '8px 16px' }),
        'sketch-host',
      )
    case 'Banner':
      return frame(
        <>
          {layer('banner', box({ ...HATCH, fill: PENCIL, hachureGap: 10 }))}
          <IconGlyph name={str(p.icon, 'info')} size={22} color={SKETCH_INK} />
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {p.title ? <span style={ink(15, { fontWeight: 700 })}>{str(p.title)}</span> : null}
            <span style={ink(14)}>{str(p.text)}</span>
            {p.actionLabel ? <span style={ink(14, { textDecoration: 'underline' })}>{str(p.actionLabel)}</span> : null}
          </span>
          {p.dismissible ? <IconGlyph name="x" size={18} color={SKETCH_INK} /> : null}
        </>,
        host({ display: 'flex', alignItems: 'flex-start', gap: 12, padding: 16, background: SKETCH_PAPER }),
        'sketch-host',
      )
    case 'Chip': {
      const on = p.kind === 'filter' && p.selected
      return frame(
        <>
          {layer(`chip-${on}`, pill(on ? { strokeWidth: 2.4 } : { strokeWidth: 1.2 }))}
          {on ? <IconGlyph name="check" size={14} color={SKETCH_INK} /> : p.icon ? <IconGlyph name={str(p.icon)} size={14} color={SKETCH_INK} /> : null}
          <span style={ink(14, { fontWeight: on || p.kind === 'status' ? 700 : 400 })}>{str(p.label, 'Chip')}</span>
        </>,
        host({ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', whiteSpace: 'nowrap' }),
        'sketch-host',
      )
    }
    case 'FAB': {
      const size = { sm: 40, md: 56, lg: 96 }[str(p.size, 'md') as 'md'] ?? 56
      return frame(
        <>
          {layer('fab', box(SOLID))}
          <IconGlyph name={str(p.icon, 'plus')} size={24} color={SKETCH_PAPER} strokeWidth={2.4} />
          {p.label ? <span style={ink(15, { color: SKETCH_PAPER, fontWeight: 700 })}>{str(p.label)}</span> : null}
        </>,
        host({ alignSelf: 'flex-end', height: size, minWidth: size, padding: p.label ? '0 18px' : 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }),
        'sketch-host',
      )
    }
    case 'OtpInput': {
      const len = Math.max(4, Math.min(8, Math.round(num(p.length, 6))))
      const value = str(p.value)
      return frame(
        <>
          {p.label ? <span style={ink(14)}>{str(p.label)}</span> : null}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            {Array.from({ length: len }, (_, i) => (
              <span key={i} style={host({ flex: '1 1 0', maxWidth: 52, height: 56, display: 'flex', alignItems: 'center', justifyContent: 'center', ...ink(24, { fontWeight: 700 }) })}>
                <Rough id={`${id}-${i}`} sig="otp" draw={box(p.error ? { strokeWidth: 2.4 } : {})} />
                {value[i] ?? ''}
              </span>
            ))}
          </div>
          {p.error ? <span style={ink(13, { fontWeight: 700 })}>! {str(p.error)}</span> : null}
        </>,
        { display: 'flex', flexDirection: 'column', gap: 8 },
      )
    }
    case 'Rating': {
      const max = Math.max(1, Math.min(10, Math.round(num(p.max, 5))))
      const value = num(p.value, 0)
      const scale = p.kind === 'scale'
      return frame(
        <>
          {p.label ? <span style={ink(14)}>{str(p.label)}</span> : null}
          <div style={{ display: 'flex', gap: scale ? 8 : 4 }}>
            {Array.from({ length: max }, (_, i) =>
              scale ? (
                <span key={i} style={host({ flex: '1 1 0', height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', ...ink(15, { fontWeight: i + 1 === Math.round(value) ? 700 : 400 }) })}>
                  <Rough id={`${id}-${i}`} sig={`sc-${i + 1 === Math.round(value)}`} draw={box(i + 1 === Math.round(value) ? { strokeWidth: 2.6 } : {})} />
                  {i + 1}
                </span>
              ) : (
                <span key={i} style={ink(26, { color: i < Math.round(value) ? SKETCH_INK : PENCIL })}>{i < Math.round(value) ? '★' : '☆'}</span>
              ),
            )}
          </div>
        </>,
        { display: 'flex', flexDirection: 'column', gap: 8 },
      )
    }
    case 'Skeleton': {
      const kind = str(p.kind, 'text')
      const h = { text: 12 * Math.max(1, num(p.lines, 3)) + 8 * (Math.max(1, num(p.lines, 3)) - 1), title: 24, avatar: 40, image: 160, button: 46, listItem: 48, card: 96 }[kind] ?? 52
      return frame(layer(`sk-${kind}`, (g, w, hh, o) => [g.rectangle(2, 2, (kind === 'avatar' ? hh : w) - 4, hh - 4, { ...o, ...HATCH, fill: PENCIL, stroke: PENCIL, hachureGap: 8 })]), host({ height: h, width: kind === 'avatar' ? 40 : undefined }), 'sketch-host')
    }
    case 'MapPreview':
      return frame(
        <>
          {layer('map', crossedBox)}
          <span style={ink(14, { position: 'relative', background: SKETCH_PAPER, padding: '0 6px' })}>⌖ {str(p.label, 'Map')}</span>
        </>,
        host({ height: num(p.height, 160), display: 'flex', alignItems: 'center', justifyContent: 'center' }),
        'sketch-host',
      )
    case 'PhotoTile': {
      const add = str(p.kind, 'add') !== 'photo'
      return frame(
        <>
          {layer(`photo-${add}`, add ? box({ strokeLineDash: [6, 6] }) : crossedBox)}
          {add ? <span style={ink(14, { position: 'relative' })}>+ {str(p.label, 'Add photo')}</span> : null}
        </>,
        host({ aspectRatio: typeof p.aspect === 'string' ? p.aspect.replace(':', ' / ') : '1 / 1', display: 'flex', alignItems: 'center', justifyContent: 'center' }),
        'sketch-host',
      )
    }
    case 'Stepper': {
      const steps: string[] = Array.isArray(p.steps) ? p.steps.map(String) : []
      const cur = Math.round(num(p.current, 0))
      return frame(
        steps.map((label, i) => (
          <span key={i} style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
            <span style={host({ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', ...ink(14, { fontWeight: 700, color: i <= cur ? SKETCH_PAPER : SKETCH_INK }) })}>
              <Rough id={`${id}-${i}`} sig={`st-${i <= cur}`} draw={(g, w, h, o) => [g.circle(w / 2, h / 2, Math.min(w, h) - 3, { ...o, ...(i <= cur ? SOLID : {}) })]} />
              <span style={{ position: 'relative' }}>{i < cur ? '✓' : i + 1}</span>
            </span>
            <span style={ink(12, { fontWeight: i === cur ? 700 : 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' })}>{label}</span>
          </span>
        )),
        { display: 'flex', alignItems: 'flex-start' },
      )
    }
  }
  return undefined
}
