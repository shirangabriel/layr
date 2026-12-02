/** Hi-fi renderers: visuals from the active design-system pack's tokens. */
import type { CSSProperties, ReactNode } from 'react'
import { IconGlyph, assetUrl } from '../../icons'
import type { DesignTokens } from '../../design-system/types'
import { renderHifiMore } from './hifi-more'
import type { Align, Justify, TextRole, TreeNode } from '../../scene/tree/types'
import {
  ALIGN,
  JUSTIFY,
  deepTone,
  fieldTextFlow,
  iconSize,
  padding,
  space,
  stackScroll,
  textStyle,
  toneColor,
  type Ctx,
  type Frame,
  type Kids,
  type ParentKind,
} from './shared'

function surfaceStyle(surface: unknown, ctx: Ctx): CSSProperties {
  if (surface === 'primary') return { background: ctx.t.color.primary, color: ctx.t.color.onPrimary }
  if (surface === 'muted') return { background: mutedBg(ctx) }
  return {}
}

const mutedBg = (ctx: Ctx) =>
  ctx.wire ? '#F4F4F4' : `color-mix(in srgb, ${ctx.t.color.onSurface} 5%, ${ctx.t.color.surface})`
/** Non-filled card styles (filled = the default muted surface). */
const cardLook = (t: DesignTokens): CSSProperties =>
  t.card.style === 'elevated'
    ? { background: t.color.surfaceContainerLow, boxShadow: t.elevation[1] }
    : t.card.style === 'outlined'
      ? { background: t.color.surface, border: `1px solid ${t.color.outlineVariant}` }
      : {}

const hairline = (ctx: Ctx) =>
  ctx.wire ? ctx.t.color.outline : `color-mix(in srgb, ${ctx.t.color.onSurface} 12%, transparent)`

/** How a node sits in its parent (flex child / grid cell / overlay layer). */
export function renderHifi(n: TreeNode, ctx: Ctx, frame: Frame, kids: Kids, parent: ParentKind): ReactNode {
  const { t } = ctx
  const p = n as TreeNode & Record<string, any> // props are validated loosely; renderers default everything
  const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d)

  switch (n.component) {
    case 'Stack': {
      const row = p.direction === 'row'
      return frame(kids(row ? 'row' : 'column'), {
        display: 'flex',
        flexDirection: row ? 'row' : 'column',
        gap: space(p.gap),
        padding: padding(p.padding),
        alignItems: ALIGN[(p.align as Align) ?? (row ? 'center' : 'stretch')],
        justifyContent: JUSTIFY[(p.justify as Justify) ?? 'start'],
        flexWrap: p.wrap ? 'wrap' : undefined,
        ...stackScroll(p.scroll, ctx),
        ...surfaceStyle(p.surface, ctx),
      })
    }
    case 'Grid': {
      const cols = typeof p.columns === 'number' ? p.columns : ctx.gridColumns
      return frame(kids('grid'), {
        display: 'grid',
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gap: space(p.gap, 'md'),
        padding: padding(p.padding),
      })
    }
    case 'Card': {
      const row = p.direction === 'row'
      return frame(kids(row ? 'row' : 'column'), {
        display: 'flex',
        flexDirection: row ? 'row' : 'column',
        alignItems: row ? 'center' : 'stretch',
        gap: space(p.gap, 'sm'),
        padding: padding(p.padding, 'md'),
        borderRadius: ctx.wire ? t.radius.image : t.radius.card,
        border: ctx.wire ? `${t.field.borderWidth}px solid ${t.color.outline}` : undefined,
        background: p.surface === 'primary' ? t.color.primary : ctx.wire ? t.color.surface : mutedBg(ctx),
        color: p.surface === 'primary' ? t.color.onPrimary : undefined,
        ...(ctx.wire || p.surface === 'primary' ? {} : cardLook(t)),
      })
    }
    case 'List':
      return frame(kids('column', p.dividers !== false ? (key) => <div key={key} className="tn-divider" style={{ height: 1, background: hairline(ctx) }} /> : undefined), { display: 'flex', flexDirection: 'column' })
    case 'Overlay':
      return frame(kids('overlay'), { position: 'relative', display: 'flex', flexDirection: 'column' })
    case 'Divider':
      return frame(null, parent === 'row' ? { width: 1, alignSelf: 'stretch', background: hairline(ctx) } : { height: 1, background: hairline(ctx) })
    case 'Spacer': {
      const size = space(p.size)
      return frame(null, n.layout?.grow ? {} : parent === 'row' ? { width: size } : { height: size })
    }

    case 'Text': {
      const role = (p.role as TextRole) ?? 'body'
      const lines = typeof p.maxLines === 'number' ? p.maxLines : 0
      return frame(str(p.text), {
        ...textStyle(role, ctx),
        color: toneColor(p.tone, t) ?? (role === 'caption' ? t.color.onSurfaceVariant : undefined),
        textAlign: p.align === 'center' ? 'center' : p.align === 'end' ? 'right' : 'left',
        ...(lines
          ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }
          : {}),
        whiteSpace: 'pre-line',
      })
    }
    case 'Icon': {
      const size = iconSize(p.size)
      return frame(<IconGlyph name={str(p.name, 'help-circle')} size={size} color={toneColor(p.tone, t) ?? 'currentColor'} />, {
        width: size,
        height: size,
        display: 'flex',
      })
    }
    case 'Image': {
      const aspect = typeof p.aspect === 'string' ? p.aspect.replace(':', ' / ') : undefined
      const circle = p.shape === 'circle'
      return frame(
        p.src ? (
          <img src={assetUrl(str(p.src))} alt={str(p.alt)} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        ) : (
          <span style={{ color: t.color.imageCaption, fontSize: 13, fontFamily: ctx.font, padding: 8, textAlign: 'center' }}>{str(p.alt, 'Image')}</span>
        ),
        {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          aspectRatio: typeof p.height === 'number' ? undefined : (aspect ?? '16 / 9'),
          height: typeof p.height === 'number' ? p.height : undefined,
          width: typeof p.width === 'number' ? p.width : undefined,
          borderRadius: circle ? '50%' : p.shape === 'square' ? 0 : ctx.wire ? t.radius.image : t.radius.card,
          background: t.color.imagePlaceholder,
          border: ctx.wire && !p.src ? `${t.field.borderWidth}px solid ${t.color.imagePlaceholderBorder}` : undefined,
          backgroundImage:
            ctx.wire && !p.src
              ? `linear-gradient(to top right, transparent calc(50% - 0.5px), ${t.color.imagePlaceholderBorder}33 50%, transparent calc(50% + 0.5px)), linear-gradient(to top left, transparent calc(50% - 0.5px), ${t.color.imagePlaceholderBorder}33 50%, transparent calc(50% + 0.5px))`
              : undefined,
        },
      )
    }
    case 'Avatar': {
      const size = { sm: 32, md: 40, lg: 56 }[str(p.size, 'md') as 'sm'] ?? 40
      const initials = str(p.name, '?')
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
      return frame(p.src && !ctx.wire ? <img src={assetUrl(str(p.src))} alt={str(p.name)} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : initials, {
        width: size,
        height: size,
        overflow: 'hidden',
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: ctx.font,
        fontWeight: 600,
        fontSize: size * 0.38,
        background: ctx.wire ? t.color.surface : `color-mix(in srgb, ${t.color.primary} 16%, ${t.color.surface})`,
        border: ctx.wire ? `${t.field.borderWidth}px solid ${t.color.outline}` : undefined,
        color: ctx.wire ? t.color.onSurface : t.color.primary,
      })
    }
    case 'Badge': {
      const c = toneColor(p.tone, t) ?? t.color.primary
      return frame(str(p.text), {
        alignSelf: 'flex-start',
        padding: '2px 8px',
        borderRadius: 999,
        fontFamily: ctx.font,
        fontSize: 12,
        fontWeight: 600,
        color: ctx.wire ? t.color.onSurface : deepTone(c, t),
        background: ctx.wire ? 'transparent' : `color-mix(in srgb, ${c} 14%, transparent)`,
        border: ctx.wire ? `1px solid ${t.color.outline}` : undefined,
      })
    }

    case 'Button': {
      const variant = str(p.variant, 'primary')
      const h = { sm: 36, md: t.button.height, lg: t.button.height + 8 }[str(p.size, 'md') as 'md'] ?? t.button.height
      const icon = p.icon ? <IconGlyph name={str(p.icon)} size={18} color="currentColor" /> : null
      const end = p.iconPosition === 'end'
      const look: CSSProperties =
        variant === 'secondary'
          ? ctx.wire
            ? { background: 'transparent', border: `${t.button.borderWidth}px solid ${t.color.outline}`, color: t.color.onSurface }
            : { background: `color-mix(in srgb, ${t.color.primary} 12%, transparent)`, color: t.color.primary }
          : variant === 'tertiary'
            ? { background: 'transparent', color: ctx.wire ? t.color.onSurface : t.color.primary, textDecoration: ctx.wire ? 'underline' : undefined }
            : variant === 'danger'
              ? { background: ctx.wire ? t.color.onSurface : t.color.error, color: t.color.onError }
              : { background: t.color.primary, color: t.color.onPrimary }
      return frame(
        <>
          {!end && icon}
          <span>{str(p.label, 'Button')}</span>
          {end && icon}
        </>,
        {
          height: h,
          padding: '0 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          borderRadius: t.radius.button,
          fontFamily: ctx.font,
          fontSize: t.typography.buttonFontSize,
          fontWeight: t.typography.buttonFontWeight,
          whiteSpace: 'nowrap',
          opacity: p.disabled ? 0.4 : 1,
          ...look,
        },
      )
    }
    case 'IconButton': {
      const variant = str(p.variant, 'tertiary')
      const filled = variant === 'primary'
      return frame(<IconGlyph name={str(p.icon, 'more-horizontal')} size={22} color="currentColor" title={str(p.label) || undefined} />, {
        width: t.touchTarget,
        height: t.touchTarget,
        borderRadius: filled && !ctx.wire ? 16 : 999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: filled ? t.color.primary : variant === 'secondary' ? mutedBg(ctx) : 'transparent',
        color: filled ? t.color.onPrimary : t.color.onSurface,
        border: ctx.wire && variant !== 'tertiary' ? `${t.button.borderWidth}px solid ${t.color.outline}` : undefined,
      })
    }
    case 'TextField': {
      const kind = str(p.kind, 'text')
      const multiline = kind === 'multiline'
      const error = str(p.error)
      const trailing = str(p.trailingIcon) || (kind === 'password' ? 'eye' : '')
      const leading = str(p.leadingIcon) || (kind === 'search' ? 'search' : '')
      const focused = p.state === 'focused'
      const bad = Boolean(error) || p.state === 'error'
      const border = bad ? t.color.error : focused ? t.color.primary : t.color.outline
      const bw = focused || bad ? 2 : t.field.borderWidth
      const value = str(p.value)
      const shown = value ? (kind === 'password' ? '•'.repeat(Math.min(value.length, 12)) : value) : str(p.placeholder)
      return frame(
        <>
          {p.label ? <span style={{ ...textStyle('label', ctx), color: t.color.onSurface }}>{str(p.label)}</span> : null}
          <div
            style={{
              ...(multiline ? { minHeight: 96 } : { height: t.field.height }),
              display: 'flex',
              alignItems: multiline ? 'flex-start' : 'center',
              gap: 8,
              padding: multiline ? '12px 14px' : '0 14px',
              borderRadius: kind === 'search' && !ctx.wire ? 999 : t.radius.field,
              background: t.color.fieldBackground,
              border: t.field.borderWidth > 0 ? `${bw}px solid ${border}` : undefined,
              boxShadow: t.field.borderWidth === 0 ? `inset 0 -${focused || bad ? 2 : 1}px 0 ${border}` : undefined,
            }}
          >
            {leading && <IconGlyph name={leading} size={18} color={t.color.placeholder} />}
            <span style={{ flex: 1, fontFamily: ctx.font, fontSize: t.typography.fieldFontSize, color: value ? t.color.onSurface : t.color.placeholder, ...fieldTextFlow(multiline) }}>
              {shown}
            </span>
            {trailing && <IconGlyph name={trailing} size={20} color={t.color.placeholder} />}
          </div>
          {error || p.helper ? (
            <span style={{ ...textStyle('caption', ctx), color: error ? t.color.error : t.color.onSurfaceVariant }}>{error || str(p.helper)}</span>
          ) : null}
        </>,
        { display: 'flex', flexDirection: 'column', gap: 8 },
      )
    }
    case 'Checkbox':
    case 'Radio':
    case 'Switch': {
      const on = Boolean(p.checked)
      const control =
        n.component === 'Switch' ? (
          <span style={{ width: 44, height: 26, borderRadius: 999, padding: 3, boxSizing: 'border-box', display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start', background: on ? t.color.primary : hairline(ctx), border: ctx.wire ? `1px solid ${t.color.outline}` : undefined, flexShrink: 0 }}>
            <span style={{ width: 20, height: 20, borderRadius: '50%', background: ctx.wire && !on ? t.color.outline : '#FFFFFF' }} />
          </span>
        ) : (
          <span style={{ width: 22, height: 22, flexShrink: 0, boxSizing: 'border-box', borderRadius: n.component === 'Radio' ? '50%' : ctx.wire ? 2 : 6, border: `2px solid ${on ? t.color.primary : t.color.outline}`, background: on && n.component === 'Checkbox' ? t.color.primary : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {on && n.component === 'Checkbox' && <IconGlyph name="check" size={14} color={t.color.onPrimary} strokeWidth={3} />}
            {on && n.component === 'Radio' && <span style={{ width: 10, height: 10, borderRadius: '50%', background: t.color.primary }} />}
          </span>
        )
      const label = <span style={{ ...textStyle('body', ctx), flex: n.component === 'Switch' ? 1 : undefined }}>{str(p.label)}</span>
      return frame(n.component === 'Switch' ? <>{label}{control}</> : <>{control}{label}</>, {
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        minHeight: t.touchTarget,
      })
    }
    case 'Select':
      return frame(
        <>
          {p.label ? <span style={{ ...textStyle('label', ctx), color: t.color.onSurface }}>{str(p.label)}</span> : null}
          <div style={{ height: t.field.height, display: 'flex', alignItems: 'center', padding: '0 14px', gap: 8, borderRadius: t.radius.field, background: t.color.fieldBackground, ...(() => {
            const c = p.state === 'error' ? t.color.error : p.state === 'focused' ? t.color.primary : t.color.outline
            const w = p.state === 'error' || p.state === 'focused' ? 2 : 1
            return t.field.borderWidth > 0 ? { border: `${p.state === 'error' || p.state === 'focused' ? 2 : t.field.borderWidth}px solid ${c}` } : { boxShadow: `inset 0 -${w}px 0 ${c}` }
          })() }}>
            <span style={{ flex: 1, fontFamily: ctx.font, fontSize: t.typography.fieldFontSize, color: p.value ? t.color.onSurface : t.color.placeholder }}>{str(p.value) || str(p.placeholder, 'Select')}</span>
            <IconGlyph name="chevron-down" size={18} color={t.color.placeholder} />
          </div>
        </>,
        { display: 'flex', flexDirection: 'column', gap: 8 },
      )
    case 'Slider': {
      const v = Math.max(0, Math.min(100, Number(p.value ?? 50)))
      return frame(
        <>
          {p.label ? <span style={textStyle('label', ctx)}>{str(p.label)}</span> : null}
          <div style={{ position: 'relative', height: 24, display: 'flex', alignItems: 'center' }}>
            <div style={{ height: 4, width: '100%', borderRadius: 2, background: hairline(ctx) }} />
            <div style={{ position: 'absolute', left: 0, height: 4, width: `${v}%`, borderRadius: 2, background: t.color.primary }} />
            <div style={{ position: 'absolute', left: `calc(${v}% - 10px)`, width: 20, height: 20, borderRadius: '50%', background: ctx.wire ? t.color.surface : t.color.primary, border: ctx.wire ? `2px solid ${t.color.outline}` : '2px solid #FFF', boxShadow: ctx.wire ? undefined : '0 1px 3px rgba(0,0,0,.25)' }} />
          </div>
        </>,
        { display: 'flex', flexDirection: 'column', gap: 8 },
      )
    }
    case 'SegmentedControl': {
      const options: string[] = Array.isArray(p.options) ? p.options.map(String) : []
      const sel = Number(p.selected ?? 0)
      return frame(
        options.map((o, i) => (
          <span key={i} style={{ flex: 1, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: ctx.wire ? 2 : 8, fontFamily: ctx.font, fontSize: 14, fontWeight: i === sel ? 600 : 500, background: i === sel ? (ctx.wire ? t.color.onSurface : t.color.surface) : 'transparent', color: i === sel && ctx.wire ? t.color.surface : t.color.onSurface, boxShadow: i === sel && !ctx.wire ? '0 1px 3px rgba(0,0,0,.12)' : undefined }}>
            {o}
          </span>
        )),
        { display: 'flex', padding: 2, gap: 2, borderRadius: ctx.wire ? 2 : 10, background: ctx.wire ? 'transparent' : mutedBg(ctx), border: ctx.wire ? `1px solid ${t.color.outline}` : undefined },
      )
    }

    case 'TopBar': {
      const trailing: string[] = Array.isArray(p.trailing) ? p.trailing.map(String) : p.trailing ? [String(p.trailing)] : []
      const icon = (name: string, key: string) => (
        <span key={key} style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <IconGlyph name={name} size={22} color="currentColor" />
        </span>
      )
      const bar = (
        <div key="bar" style={{ height: 44, display: 'flex', alignItems: 'center' }}>
          <div style={{ flex: 1, display: 'flex' }}>{p.leading ? icon(str(p.leading), 'lead') : null}</div>
          {!p.large && <span style={{ ...textStyle('headline', ctx), fontSize: 17, whiteSpace: 'nowrap' }}>{str(p.title)}</span>}
          <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}>{trailing.map((n2, i) => icon(n2, `t${i}`))}</div>
        </div>
      )
      return frame(
        [bar, p.large ? <span key="large" style={{ ...textStyle('title', ctx), padding: '0 16px 8px' }}>{str(p.title)}</span> : null],
        { display: 'flex', flexDirection: 'column', padding: '0 4px' },
      )
    }
    case 'TabBar': {
      const items: { icon?: string; label?: string }[] = Array.isArray(p.items) ? p.items : []
      const sel = Number(p.selected ?? 0)
      return frame(
        items.map((it, i) => (
          <span key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: i === sel ? (ctx.wire ? t.color.onSurface : t.color.primary) : t.color.onSurfaceVariant, fontWeight: i === sel && ctx.wire ? 700 : 500 }}>
            <IconGlyph name={it.icon ?? 'help-circle'} size={24} color="currentColor" strokeWidth={i === sel && ctx.wire ? 2.5 : 2} />
            <span style={{ fontFamily: ctx.font, fontSize: 11 }}>{it.label ?? ''}</span>
          </span>
        )),
        { display: 'flex', padding: '8px 0', borderTop: `1px solid ${hairline(ctx)}`, background: t.color.surface },
      )
    }
    case 'Tabs': {
      const items: string[] = Array.isArray(p.items) ? p.items.map(String) : []
      const sel = Number(p.selected ?? 0)
      return frame(
        items.map((it, i) => (
          <span key={i} style={{ flex: 1, textAlign: 'center', padding: '12px 0', fontFamily: ctx.font, fontSize: 14, fontWeight: i === sel ? 600 : 500, color: i === sel ? (ctx.wire ? t.color.onSurface : t.color.primary) : t.color.onSurfaceVariant, borderBottom: `2px solid ${i === sel ? (ctx.wire ? t.color.onSurface : t.color.primary) : 'transparent'}` }}>
            {it}
          </span>
        )),
        { display: 'flex', borderBottom: `1px solid ${hairline(ctx)}` },
      )
    }
    case 'Link':
      return frame(str(p.text, 'Link'), {
        ...textStyle('label', ctx),
        color: ctx.wire ? t.color.onSurface : t.color.primary,
        textDecoration: ctx.wire ? 'underline' : undefined,
        textAlign: p.align === 'center' ? 'center' : p.align === 'end' ? 'right' : 'left',
      })
    case 'ListItem': {
      const trailing = str(p.trailing)
      const on = Boolean(p.checked)
      const trail =
        trailing === 'chevron' ? <IconGlyph name="chevron-right" size={20} color={t.color.onSurfaceVariant} />
        : trailing === 'checkbox' ? <span style={{ width: 24, height: 24, borderRadius: ctx.wire ? 2 : 999, border: `2px solid ${on ? t.color.primary : t.color.outline}`, background: on ? t.color.primary : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>{on && <IconGlyph name="check" size={14} color={t.color.onPrimary} strokeWidth={3} />}</span>
        : trailing === 'switch' ? <span style={{ width: 44, height: 26, borderRadius: 999, padding: 3, boxSizing: 'border-box', display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start', background: on ? t.color.primary : hairline(ctx) }}><span style={{ width: 20, height: 20, borderRadius: '50%', background: '#FFF' }} /></span>
        : trailing ? <span style={{ ...textStyle('label', ctx), color: t.color.onSurfaceVariant }}>{trailing}</span>
        : null
      return frame(
        <>
          {p.leading ? (
            <span style={{ width: 40, height: 40, borderRadius: ctx.wire ? 2 : 12, display: 'flex', alignItems: 'center', justifyContent: 'center', background: ctx.wire ? 'transparent' : mutedBg(ctx), border: ctx.wire ? `1px solid ${t.color.outline}` : undefined, flexShrink: 0 }}>
              <IconGlyph name={str(p.leading)} size={20} color="currentColor" />
            </span>
          ) : null}
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ ...textStyle('body', ctx), fontWeight: 500 }}>{str(p.title)}</span>
            {p.subtitle ? <span style={{ ...textStyle('caption', ctx), color: t.color.onSurfaceVariant, fontSize: 13 }}>{str(p.subtitle)}</span> : null}
          </span>
          {trail}
        </>,
        { display: 'flex', alignItems: 'center', gap: 16, minHeight: 56, padding: '8px 0' },
      )
    }

    case 'ProgressBar': {
      const v = Math.max(0, Math.min(1, Number(p.value ?? 0)))
      return frame(
        <>
          {p.label ? <span style={textStyle('label', ctx)}>{str(p.label)}</span> : null}
          <div style={{ height: 8, borderRadius: 4, background: hairline(ctx), overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${v * 100}%`, background: t.color.primary }} />
          </div>
        </>,
        { display: 'flex', flexDirection: 'column', gap: 8 },
      )
    }
    case 'ProgressRing': {
      const v = Math.max(0, Math.min(1, Number(p.value ?? 0)))
      const size = { sm: 48, md: 96, lg: 160 }[str(p.size, 'md') as 'md'] ?? 96
      const stroke = size / 10
      const r = (size - stroke) / 2
      const c = 2 * Math.PI * r
      return frame(
        <>
          <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }} aria-hidden>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={hairline(ctx)} strokeWidth={stroke} />
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={t.color.primary} strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - v)} strokeLinecap="round" />
          </svg>
          {p.label ? (
            <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: stroke * 1.5, ...textStyle(size >= 120 ? 'headline' : 'label', ctx) }}>{str(p.label)}</span>
          ) : null}
        </>,
        { position: 'relative', width: size, height: size, alignSelf: 'center' },
      )
    }
    case 'Pagination': {
      const steps = Number(p.steps ?? 3)
      const cur = Number(p.current ?? 1)
      return frame(
        Array.from({ length: steps }, (_, i) => (
          <span key={i} style={{ width: i + 1 === cur ? 24 : 8, height: 8, borderRadius: 999, background: ctx.wire ? t.color.onSurface : t.color.primary, opacity: i + 1 === cur ? 1 : 0.2 }} />
        )),
        { display: 'flex', justifyContent: 'center', gap: 8, padding: '8px 0' },
      )
    }

    case 'Instance':
    case 'Slot':
      return frame(
        <span style={{ fontFamily: ctx.font, fontSize: 12 }}>
          {n.component === 'Instance' ? `Missing component “${str(p.of, '?')}”` : `Slot: ${str(p.name, 'content')}`}
        </span>,
        { padding: 12, border: `1px dashed ${n.component === 'Instance' ? t.color.error : t.color.outline}`, color: n.component === 'Instance' ? t.color.error : t.color.onSurfaceVariant, borderRadius: 8 },
      )
  }
  const more = renderHifiMore(n, ctx, frame, kids)
  if (more !== undefined) return more
  return frame(<span style={{ fontSize: 12, color: t.color.onSurfaceVariant }}>Unknown: {String(n.component)}</span>, { padding: 8, border: `1px dashed ${t.color.outline}` })
}
