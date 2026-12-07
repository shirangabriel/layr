/**
 * Hi-fi renderers for the second wave of primitives: sheets, dialogs, feedback
 * (snackbar, banner, skeleton), chips, FAB, OTP, rating, map, photo tiles, stepper.
 * Visuals come from the pack's tokens, like hifi.tsx.
 */
import type { CSSProperties, ReactNode } from 'react'
import { IconGlyph, assetUrl } from '../../icons'
import type { TreeNode } from '../../scene/tree/types'
import { deepTone, padding, paddingY, space, textStyle, toneColor, type Ctx, type Frame, type Kids } from './shared'

const mix = (c: string, pct: number, base: string) => `color-mix(in srgb, ${c} ${pct}%, ${base})`

/** Star path in a 24×24 box. */
const STAR = 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z'

export function renderHifiMore(n: TreeNode, ctx: Ctx, frame: Frame, kids: Kids): ReactNode | undefined {
  const { t } = ctx
  const p = n as TreeNode & Record<string, any>
  const str = (v: unknown, d = '') => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : d)
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const hairline = mix(t.color.onSurface, 12, 'transparent')
  const skeleton = mix(t.color.onSurface, 8, t.color.surface)

  switch (n.component) {
    case 'BottomSheet':
      return frame(
        <>
          {p.handle !== false && <span style={{ alignSelf: 'center', width: 32, height: 4, borderRadius: 2, background: mix(t.color.onSurface, 30, 'transparent'), marginBottom: 8 }} />}
          {p.title ? <span style={{ ...textStyle('headline', ctx) }}>{str(p.title)}</span> : null}
          {kids('column')}
        </>,
        {
          display: 'flex',
          flexDirection: 'column',
          gap: space(p.gap, 'md'),
          padding: padding(p.padding, 'lg'),
          paddingTop: p.handle !== false ? 12 : undefined,
          paddingBottom: paddingY(p.padding, 'lg') + (ctx.sheetInsetBottom ?? 0),
          background: t.color.surfaceContainerLow,
          borderRadius: `${t.radius.sheet}px ${t.radius.sheet}px 0 0`,
          boxShadow: t.elevation[3],
          maxHeight: '90%',
          overflow: 'hidden',
        },
      )
    case 'Dialog':
      return frame(
        <>
          {p.title ? <span style={textStyle('headline', ctx)}>{str(p.title)}</span> : null}
          {p.text ? <span style={{ ...textStyle('body', ctx), color: t.color.onSurfaceVariant }}>{str(p.text)}</span> : null}
          {kids('column')}
        </>,
        {
          display: 'flex',
          flexDirection: 'column',
          gap: space(p.gap, 'md'),
          padding: padding(p.padding, 'lg'),
          width: '100%',
          maxWidth: 360,
          background: t.color.surfaceContainerHigh,
          borderRadius: Math.max(t.radius.sheet, 16),
          boxShadow: t.elevation[3],
        },
      )
    case 'Snackbar': {
      const accent = toneColor(p.tone, t)
      return frame(
        <>
          <span style={{ ...textStyle('label', ctx), flex: 1, fontWeight: 400, color: t.color.surface }}>{str(p.text, 'Saved')}</span>
          {p.actionLabel ? <span style={{ ...textStyle('label', ctx), color: accent ?? mix(t.color.primary, 55, '#FFFFFF') }}>{str(p.actionLabel)}</span> : null}
        </>,
        {
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          minHeight: 48,
          padding: '8px 16px',
          borderRadius: Math.min(t.radius.card, 8),
          background: t.color.onSurface,
          boxShadow: t.elevation[2],
          borderLeft: accent ? `4px solid ${accent}` : undefined,
        },
      )
    }
    case 'Banner': {
      const c = toneColor(p.tone ?? 'primary', t) ?? t.color.primary
      const icon = str(p.icon) || (p.tone === 'danger' ? 'alert-circle' : p.tone === 'success' ? 'check-circle' : p.tone === 'warning' ? 'alert-circle' : 'info')
      return frame(
        <>
          <IconGlyph name={icon} size={22} color={deepTone(c, t)} />
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            {p.title ? <span style={{ ...textStyle('label', ctx), fontWeight: 600 }}>{str(p.title)}</span> : null}
            <span style={textStyle('label', ctx)}>{str(p.text)}</span>
            {p.actionLabel ? <span style={{ ...textStyle('label', ctx), color: deepTone(c, t), fontWeight: 600, marginTop: 6 }}>{str(p.actionLabel)}</span> : null}
          </span>
          {p.dismissible ? <IconGlyph name="x" size={18} color={t.color.onSurfaceVariant} /> : null}
        </>,
        {
          display: 'flex',
          alignItems: 'flex-start',
          gap: 12,
          padding: 16,
          borderRadius: t.radius.card,
          background: mix(c, 12, t.color.surface),
          border: `1px solid ${mix(c, 35, 'transparent')}`,
          color: t.color.onSurface,
        },
      )
    }
    case 'Chip': {
      const kind = str(p.kind, 'assist')
      const on = kind === 'filter' && Boolean(p.selected)
      const status = kind === 'status'
      const c = status ? (toneColor(p.tone ?? 'primary', t) ?? t.color.primary) : t.color.primary
      const style: CSSProperties = status
        ? { background: mix(c, 14, t.color.surface), color: deepTone(c, t), border: 'none' }
        : on
          ? { background: t.color.secondaryContainer, color: t.color.onSecondaryContainer, border: `1px solid ${t.color.secondaryContainer}` }
          : { background: t.color.surface, color: t.color.onSurface, border: `1px solid ${t.color.outlineVariant}` }
      return frame(
        <>
          {on ? <IconGlyph name="check" size={16} color="currentColor" /> : p.icon ? <IconGlyph name={str(p.icon)} size={16} color={status ? 'currentColor' : t.color.primary} /> : null}
          {status && !p.icon ? <span style={{ width: 8, height: 8, borderRadius: '50%', background: c }} /> : null}
          <span>{str(p.label, 'Chip')}</span>
        </>,
        {
          alignSelf: 'flex-start',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          height: 32,
          padding: '0 12px',
          borderRadius: t.radius.chip,
          fontFamily: ctx.font,
          fontSize: 14,
          fontWeight: status ? 600 : 500,
          whiteSpace: 'nowrap',
          ...style,
        },
      )
    }
    case 'FAB': {
      const size = { sm: 40, md: 56, lg: 96 }[str(p.size, 'md') as 'md'] ?? 56
      const surface = p.variant === 'surface'
      const label = str(p.label)
      return frame(
        <>
          <IconGlyph name={str(p.icon, 'plus')} size={size >= 96 ? 36 : 24} color="currentColor" />
          {label ? <span style={{ fontFamily: ctx.font, fontSize: t.typography.buttonFontSize, fontWeight: t.typography.buttonFontWeight }}>{label}</span> : null}
        </>,
        {
          alignSelf: 'flex-end',
          height: size,
          minWidth: size,
          padding: label ? '0 20px 0 16px' : 0,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          borderRadius: size >= 96 ? 28 : 16,
          background: surface ? t.color.surfaceContainerHigh : t.color.primaryContainer,
          color: surface ? t.color.primary : t.color.onPrimaryContainer,
          boxShadow: t.elevation[3],
        },
      )
    }
    case 'OtpInput': {
      const len = Math.max(4, Math.min(8, Math.round(num(p.length, 6))))
      const value = str(p.value).slice(0, len)
      const error = str(p.error)
      const bad = Boolean(error) || p.state === 'error'
      return frame(
        <>
          {p.label ? <span style={textStyle('label', ctx)}>{str(p.label)}</span> : null}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            {Array.from({ length: len }, (_, i) => {
              const focus = !bad && i === value.length && p.state !== 'disabled'
              return (
                <span
                  key={i}
                  style={{
                    flex: '1 1 0',
                    maxWidth: 52,
                    height: 56,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: t.radius.field || 8,
                    background: t.color.fieldBackground,
                    border: `${focus || bad ? 2 : 1}px solid ${bad ? t.color.error : focus ? t.color.primary : t.color.outline}`,
                    ...textStyle('title', ctx),
                  }}
                >
                  {value[i] ?? ''}
                </span>
              )
            })}
          </div>
          {error ? <span style={{ ...textStyle('caption', ctx), color: t.color.error }}>{error}</span> : null}
        </>,
        { display: 'flex', flexDirection: 'column', gap: 8 },
      )
    }
    case 'Rating': {
      const max = Math.max(1, Math.min(10, Math.round(num(p.max, 5))))
      const value = Math.max(0, Math.min(max, num(p.value, 0)))
      const size = { sm: 20, md: 28, lg: 40 }[str(p.size, 'md') as 'md'] ?? 28
      const scale = p.kind === 'scale'
      const items = Array.from({ length: max }, (_, i) =>
        scale ? (
          <span
            key={i}
            style={{
              flex: '1 1 0',
              height: size + 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: t.radius.button > 20 ? 999 : t.radius.field || 8,
              border: `1px solid ${i + 1 === Math.round(value) ? t.color.primary : t.color.outlineVariant}`,
              background: i + 1 === Math.round(value) ? t.color.primary : 'transparent',
              color: i + 1 === Math.round(value) ? t.color.onPrimary : t.color.onSurface,
              ...textStyle('label', ctx),
            }}
          >
            {i + 1}
          </span>
        ) : (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden>
            <defs>
              <clipPath id={`${n.id}-c${i}`}>
                <rect x="0" y="0" width={24 * Math.max(0, Math.min(1, value - i))} height="24" />
              </clipPath>
            </defs>
            <path d={STAR} fill="none" stroke={t.color.outline} strokeWidth={1.5} strokeLinejoin="round" />
            <path d={STAR} fill={t.color.warning} stroke={t.color.warning} strokeWidth={1.5} strokeLinejoin="round" clipPath={`url(#${n.id}-c${i})`} />
          </svg>
        ),
      )
      return frame(
        <>
          {p.label ? <span style={textStyle('label', ctx)}>{str(p.label)}</span> : null}
          <div style={{ display: 'flex', gap: scale ? 8 : 4, justifyContent: scale ? 'stretch' : 'flex-start' }}>{items}</div>
        </>,
        { display: 'flex', flexDirection: 'column', gap: 8 },
      )
    }
    case 'Skeleton': {
      const kind = str(p.kind, 'text')
      const bar = (w: string | number, h: number, key?: number, r = 6) => <span key={key} style={{ display: 'block', width: w, height: h, borderRadius: r, background: skeleton }} />
      const lines = Math.max(1, Math.round(num(p.lines, 3)))
      const content: Record<string, ReactNode> = {
        text: Array.from({ length: lines }, (_, i) => bar(i === lines - 1 && lines > 1 ? '60%' : '100%', 12, i)),
        title: bar('70%', 24),
        avatar: bar(40, 40, undefined, 999),
        image: <span style={{ display: 'block', aspectRatio: '16 / 9', borderRadius: t.radius.card, background: skeleton }} />,
        button: bar('100%', t.button.height, undefined, t.radius.button),
        listItem: (
          <span style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            {bar(40, 40, undefined, 12)}
            <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {bar('70%', 14)}
              {bar('45%', 12)}
            </span>
          </span>
        ),
        card: (
          <span style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16, borderRadius: t.radius.card, border: `1px solid ${hairline}` }}>
            {bar('55%', 18)}
            {bar('100%', 12)}
            {bar('80%', 12)}
          </span>
        ),
      }
      return frame(content[kind] ?? content.text, { display: 'flex', flexDirection: 'column', gap: 8 }, 'tn-skeleton')
    }
    case 'MapPreview': {
      const pins = Math.max(0, Math.min(8, Math.round(num(p.pins, 1))))
      const spots = [[52, 46], [28, 30], [72, 64], [40, 72], [80, 26], [18, 60], [62, 18], [88, 80]]
      const water = mix(t.color.primary, 10, '#E8EEF2')
      return frame(
        <>
          <svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100" style={{ position: 'absolute', inset: 0 }} aria-hidden>
            <rect width="100" height="100" fill="#EEF0EA" />
            <path d="M0 78 C 20 70, 30 88, 55 80 S 90 70, 100 76 L100 100 L0 100Z" fill={water} />
            <g stroke="#FFFFFF" strokeWidth="3.2" fill="none" vectorEffect="non-scaling-stroke">
              <path d="M-5 35 L105 22" vectorEffect="non-scaling-stroke" />
              <path d="M30 -5 L42 105" vectorEffect="non-scaling-stroke" />
              <path d="M70 -5 L62 105" vectorEffect="non-scaling-stroke" />
            </g>
            <g stroke="#D9DCD3" strokeWidth="1.2" fill="none">
              <path d="M-5 58 L105 50" vectorEffect="non-scaling-stroke" />
              <path d="M12 -5 L18 105" vectorEffect="non-scaling-stroke" />
              <path d="M88 -5 L84 105" vectorEffect="non-scaling-stroke" />
            </g>
            {p.route && pins >= 2 ? (
              <polyline
                points={spots.slice(0, pins).map(([x, y]) => `${x},${y}`).join(' ')}
                fill="none"
                stroke={t.color.primary}
                strokeWidth="3"
                strokeDasharray="6 4"
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
          {spots.slice(0, pins).map(([x, y], i) => (
            <span key={i} style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, transform: 'translate(-50%, -100%)', display: 'flex' }}>
              <svg width="28" height="34" viewBox="0 0 28 34" aria-hidden>
                <path d="M14 33s12-11.3 12-19A12 12 0 0 0 2 14c0 7.7 12 19 12 19z" fill={i === 0 ? t.color.primary : t.color.secondary} stroke="#FFFFFF" strokeWidth="2" />
                <circle cx="14" cy="14" r="4.5" fill="#FFFFFF" />
              </svg>
            </span>
          ))}
          {p.label ? (
            <span style={{ position: 'absolute', left: 12, bottom: 12, padding: '4px 10px', borderRadius: 999, background: t.color.surface, boxShadow: t.elevation[1], ...textStyle('caption', ctx), color: t.color.onSurface }}>
              {str(p.label)}
            </span>
          ) : null}
        </>,
        { position: 'relative', height: num(p.height, 160), borderRadius: t.radius.card, overflow: 'hidden' },
      )
    }
    case 'PhotoTile': {
      const add = str(p.kind, 'add') !== 'photo'
      const aspect = typeof p.aspect === 'string' ? p.aspect.replace(':', ' / ') : '1 / 1'
      return frame(
        add ? (
          <>
            <IconGlyph name="camera" size={24} color={t.color.primary} />
            <span style={{ ...textStyle('caption', ctx), color: t.color.primary, fontWeight: 600 }}>{str(p.label, 'Add photo')}</span>
          </>
        ) : (
          <>
            {p.src ? (
              <img src={assetUrl(str(p.src))} alt={str(p.label)} draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <IconGlyph name="image" size={28} color={t.color.imageCaption} />
            )}
            {p.removable ? (
              <span style={{ position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: '50%', background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <IconGlyph name="x" size={14} color="#FFFFFF" strokeWidth={2.5} />
              </span>
            ) : null}
          </>
        ),
        {
          position: 'relative',
          aspectRatio: aspect,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          overflow: 'hidden',
          borderRadius: Math.min(t.radius.card, 12),
          background: add ? mix(t.color.primary, 6, t.color.surface) : t.color.imagePlaceholder,
          border: add ? `1.5px dashed ${mix(t.color.primary, 55, 'transparent')}` : undefined,
        },
      )
    }
    case 'Stepper': {
      const STEP_R = 14
      const STEP_GAP = 4
      const steps: string[] = Array.isArray(p.steps) ? p.steps.map(String) : []
      const cur = Math.round(num(p.current, 0))
      return frame(
        steps.map((label, i) => {
          const done = i < cur
          const active = i === cur
          return (
            <span key={i} style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, position: 'relative' }}>
              {/* Connector from the previous circle's edge to this one's, with a gap at each end. */}
              {i > 0 && <span style={{ position: 'absolute', top: 13, right: `calc(50% + ${STEP_R + STEP_GAP}px)`, width: `calc(100% - ${2 * (STEP_R + STEP_GAP)}px)`, height: 2, borderRadius: 1, background: done || active ? t.color.primary : hairline }} />}
              <span
                style={{
                  position: 'relative',
                  zIndex: 1,
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: done || active ? t.color.primary : t.color.surface,
                  border: done || active ? 'none' : `2px solid ${t.color.outlineVariant}`,
                  boxSizing: 'border-box',
                  color: done || active ? t.color.onPrimary : t.color.onSurfaceVariant,
                  fontFamily: ctx.font,
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                {done ? <IconGlyph name="check" size={16} color="currentColor" strokeWidth={2.5} /> : i + 1}
              </span>
              <span style={{ ...textStyle('caption', ctx), color: active ? t.color.onSurface : t.color.onSurfaceVariant, fontWeight: active ? 600 : 400, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
                {label}
              </span>
            </span>
          )
        }),
        { display: 'flex', alignItems: 'flex-start', padding: '4px 0' },
      )
    }
  }
  return undefined
}
