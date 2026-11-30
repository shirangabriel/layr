/**
 * Figma → Layr screens. Translates intent, drops styling (docs/architecture-v2.md,
 * "Importing from Figma"):
 *
 *   pages → pages, top-level frames → screens (frame size picks the device),
 *   auto layout → Stack / Grid with spacing snapped to tokens,
 *   component instances → catalog components by name (Material 3 / iOS kits),
 *   text → Text / Link with a role from size and weight,
 *   image fills → Image placeholders, small vectors → Icon (glyph by name),
 *   prototype links → node actions, dominant primary + font → project theme.
 *
 * Whatever can't be classified confidently is converted best-effort and listed
 * in `issues` so an agent (or the user) can tidy it. Pure: no network, no DOM.
 */
import { GOOGLE_FONTS } from '../../design-system/font-list.ts'
import { ICON_NAMES } from '../../icons/glyphs.ts'
import type { TargetPlatform } from '../../projects/types.ts'
import { DEVICE_PRESETS, targetPlatformOf } from '../../scene/devices.ts'
import { SPACE, type SpaceToken, type TextRole, type TreeNode } from '../../scene/tree/types.ts'
import type { FigmaColor, FigmaComponentMeta, FigmaFile, FigmaNode, FigmaNodesResponse, FigmaPaint } from './types.ts'

export type ImportIssueKind =
  | 'device'
  | 'inferred-layout'
  | 'unmatched-component'
  | 'image-placeholder'
  | 'icon'
  | 'spacing'
  | 'skipped'
  | 'link'
  | 'font'
  | 'absolute'

export interface ImportIssue {
  kind: ImportIssueKind
  severity: 'warning' | 'info'
  message: string
  screenId?: string
  nodeId?: string
  figmaId?: string
  figmaName?: string
}

export interface ImportedScreen {
  id: string
  name: string
  figmaId: string
  platform: TargetPlatform
  deviceId: string
  orientation: 'portrait' | 'landscape'
  root: TreeNode
}

export interface FigmaImport {
  name: string
  pages: { name: string; screens: ImportedScreen[] }[]
  theme: { designSystem?: 'material' | 'apple'; primaryColor?: string; font?: string }
  fidelity: 'wireframe' | 'hifi'
  issues: ImportIssue[]
  stats: {
    screens: number
    nodes: number
    components: number
    inferredLayouts: number
    imagePlaceholders: number
    links: number
  }
}

interface Source {
  name: string
  roots: FigmaNode[]
  components: Record<string, FigmaComponentMeta>
  componentSets: Record<string, { name?: string }>
}

/** Normalize a whole-file response or a nodes response into roots to import. */
export function sourceFromFile(file: FigmaFile): Source {
  return {
    name: file.name ?? 'Figma import',
    roots: (file.document.children ?? []).filter((c) => c.type === 'CANVAS'),
    components: file.components ?? {},
    componentSets: file.componentSets ?? {},
  }
}

export function sourceFromNodes(res: FigmaNodesResponse): Source {
  const entries = Object.values(res.nodes).filter((n): n is NonNullable<typeof n> => !!n)
  return {
    name: res.name ?? 'Figma import',
    roots: entries.map((e) => e.document),
    components: Object.assign({}, ...entries.map((e) => e.components ?? {})),
    componentSets: Object.assign({}, ...entries.map((e) => e.componentSets ?? {})),
  }
}

// ——— colour / geometry helpers ———

const hex2 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')
export const toHex = (c: FigmaColor) => `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`.toUpperCase()

function hsl(c: FigmaColor): { h: number; s: number; l: number } {
  const { r, g, b } = c
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  return { h, s, l }
}

function colorDistance(a: string, b: string): number {
  const p = (x: string) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16))
  const [r1, g1, b1] = p(a)
  const [r2, g2, b2] = p(b)
  return Math.hypot(r1! - r2!, g1! - g2!, b1! - b2!)
}

const visiblePaint = (p: FigmaPaint) => p.visible !== false && (p.opacity ?? 1) > 0.05
const solidFill = (n: FigmaNode): FigmaColor | null => {
  const p = (n.fills ?? []).filter(visiblePaint).reverse().find((f) => f.type === 'SOLID' && f.color)
  return p?.color && (p.color.a ?? 1) * (p.opacity ?? 1) > 0.05 ? p.color : null
}
const hasImageFill = (n: FigmaNode) => (n.fills ?? []).some((f) => visiblePaint(f) && f.type === 'IMAGE')
const hasStroke = (n: FigmaNode) => (n.strokes ?? []).some(visiblePaint)
const isSaturated = (c: FigmaColor) => {
  const { s, l } = hsl(c)
  const chroma = Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)
  return s > 0.2 && chroma > 0.15 && l > 0.15 && l < 0.85
}

const box = (n: FigmaNode) => n.absoluteBoundingBox ?? { x: 0, y: 0, width: 0, height: 0 }
const visible = (n: FigmaNode) => n.visible !== false && (n.opacity ?? 1) > 0.01
const kids = (n: FigmaNode) => (n.children ?? []).filter(visible)

function walk(n: FigmaNode, fn: (n: FigmaNode) => void) {
  if (!visible(n)) return
  fn(n)
  for (const c of n.children ?? []) walk(c, fn)
}

function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'node'
  )
}

const SPACE_ENTRIES = Object.entries(SPACE) as [SpaceToken, number][]
function nearestToken(px: number): SpaceToken {
  let best: SpaceToken = 'none'
  for (const [k, v] of SPACE_ENTRIES) if (Math.abs(v - px) < Math.abs(SPACE[best] - px)) best = k
  return best
}

// ——— icons ———

const ICONS = new Set<string>(ICON_NAMES)
const ICON_SYNONYMS: Record<string, string> = {
  gear: 'settings', cog: 'settings', preferences: 'settings', profile: 'user', person: 'user', account: 'user',
  people: 'users', group: 'users', team: 'users', notification: 'bell', notifications: 'bell', alarm: 'bell',
  close: 'x', cancel: 'x', dismiss: 'x', clear: 'x', add: 'plus', new: 'plus', remove: 'minus', delete: 'trash',
  bin: 'trash', pencil: 'edit', 'edit-2': 'edit', create: 'edit', back: 'chevron-left', 'arrow-back': 'arrow-left',
  'arrow-back-ios': 'chevron-left', forward: 'chevron-right', 'arrow-forward': 'arrow-right',
  'arrow-forward-ios': 'chevron-right', next: 'chevron-right', 'expand-more': 'chevron-down',
  'expand-less': 'chevron-up', reload: 'refresh', retry: 'refresh', sync: 'refresh', 'refresh-cw': 'refresh',
  autorenew: 'refresh', cached: 'refresh', rotate: 'rotate-cw', 'rotate-right': 'rotate-cw', redo: 'rotate-cw',
  'more-vert': 'more-vertical', 'more-horiz': 'more-horizontal',
  more: 'more-horizontal', dots: 'more-horizontal', ellipsis: 'more-horizontal', hamburger: 'menu',
  email: 'mail', envelope: 'mail', visibility: 'eye', show: 'eye', 'visibility-off': 'eye-off', hide: 'eye-off',
  time: 'clock', schedule: 'clock', timer: 'clock', event: 'calendar', date: 'calendar', location: 'map-pin',
  place: 'map-pin', pin: 'map-pin', map: 'map-pin', favorite: 'heart', like: 'heart', love: 'heart',
  chat: 'message-circle', message: 'message-circle', comment: 'message-circle', bubble: 'message-circle',
  photo: 'image', picture: 'image', gallery: 'image', call: 'phone', logout: 'log-out', 'sign-out': 'log-out',
  login: 'log-in', 'sign-in': 'log-in', basket: 'shopping-bag', bag: 'shopping-bag', store: 'shopping-bag',
  'shopping-cart': 'cart', help: 'help-circle', question: 'help-circle', support: 'help-circle',
  warning: 'alert-circle', error: 'alert-circle', alert: 'alert-circle', done: 'check', tick: 'check',
  checkmark: 'check', success: 'check-circle', lightning: 'zap', flash: 'zap', bolt: 'zap', magic: 'sparkles',
  stars: 'sparkles', ai: 'sparkles', chart: 'bar-chart', analytics: 'bar-chart', stats: 'bar-chart',
  insights: 'bar-chart', tune: 'sliders', save: 'bookmark', volume: 'volume-2', sound: 'volume-2',
  speaker: 'volume-2', light: 'sun', 'light-mode': 'sun', dark: 'moon', 'dark-mode': 'moon', language: 'globe',
  web: 'globe', world: 'globe', card: 'credit-card', payment: 'credit-card', wallet: 'credit-card',
  external: 'external-link', 'open-in-new': 'external-link', house: 'home', microphone: 'mic', voice: 'mic',
  attach: 'link', attachment: 'link', 'content-copy': 'copy', duplicate: 'copy', 'file-download': 'download',
  'file-upload': 'upload', 'cloud-upload': 'upload', 'cloud-download': 'download', present: 'gift',
}
const ICON_NOISE = new Set([
  'ic', 'icon', 'icons', 'glyph', 'symbol', 'sf', 'material', 'mi', 'outline', 'outlined', 'filled', 'fill', 'line',
  'regular', 'rounded', 'round', 'sharp', 'solid', 'two', 'tone', 'size', 'style', 'type', 'default', 'name',
  'variant', 'state', 'md', 'sm', 'lg', 'xs', 'xl', 'small', 'medium', 'large', 'light', 'bold', 'mono',
])

/** Glyph name for a Figma icon layer, or null if nothing matches. */
export function iconNameFor(...names: (string | undefined)[]): string | null {
  for (const raw of names) {
    if (!raw) continue
    for (const segment of raw.split(/[/,=]/).reverse()) {
      const tokens = slug(segment)
        .split('-')
        .filter((t) => t && !ICON_NOISE.has(t) && !/^\d+(px|dp|pt)?$/.test(t))
      const tries: string[] = []
      for (let len = tokens.length; len >= 1; len--) {
        for (let i = 0; i + len <= tokens.length; i++) tries.push(tokens.slice(i, i + len).join('-'))
      }
      for (const t of tries) {
        if (ICONS.has(t)) return t
        if (ICON_SYNONYMS[t]) return ICON_SYNONYMS[t]!
      }
    }
  }
  return null
}

// ——— component recognition ———

type Kind =
  | 'IconButton' | 'Button' | 'TextField' | 'Checkbox' | 'Switch' | 'Radio' | 'Select' | 'Slider'
  | 'SegmentedControl' | 'Bar' | 'Tabs' | 'ListItem' | 'List' | 'Avatar' | 'Badge' | 'ProgressRing'
  | 'ProgressBar' | 'Pagination' | 'Divider' | 'Card'

const KIND_RULES: [RegExp, Kind][] = [
  [/icon ?button|\bfab\b|floating action/, 'IconButton'],
  [/text ?field|textfield|\binput\b|text ?input|search ?(bar|field)|text ?area|textarea|form ?field/, 'TextField'],
  [/check ?box/, 'Checkbox'],
  [/\bswitch\b|\btoggle\b/, 'Switch'],
  [/\bradio\b/, 'Radio'],
  [/segment/, 'SegmentedControl'],
  [/\bbutton\b|\bbtn\b|\bcta\b/, 'Button'],
  [/\bselect\b|dropdown|drop-down|\bpicker\b|combo ?box/, 'Select'],
  [/\bslider\b/, 'Slider'],
  [/tab ?bar|bottom ?nav|navigation ?bar|nav ?bar|app ?bar|top ?bar|toolbar|\bheader\b/, 'Bar'],
  [/\btabs?\b/, 'Tabs'],
  [/list ?item|list ?tile|\bcell\b|table ?row|menu ?item/, 'ListItem'],
  [/^list$|list ?view|\blist\b(?! ?item)/, 'List'],
  [/avatar/, 'Avatar'],
  [/\bbadge\b|\bchip\b|\btag\b|\bpill\b/, 'Badge'],
  [/progress ?(ring|circle|circular)|spinner|activity ?indicator|loader/, 'ProgressRing'],
  [/progress/, 'ProgressBar'],
  [/page ?control|pagination|page ?indicator|\bdots\b|carousel ?indicator/, 'Pagination'],
  [/divider|separator|\brule\b/, 'Divider'],
  [/\bcard\b|\btile\b/, 'Card'],
]

const CHROME = /status ?bar|home ?indicator|\bnotch\b|dynamic ?island|safe ?area|keyboard|system ?bar|gesture ?bar/i

// ——— conversion ———

interface Ctx {
  src: Source
  issues: ImportIssue[]
  screenId: string
  screenBox: { x: number; y: number; width: number; height: number }
  used: Set<string>
  primary?: string
  links: { node: TreeNode; dest?: string; back?: boolean; figma: FigmaNode }[]
  stats: FigmaImport['stats']
  roundedSpacing: number
  /** Figma node id → what it became (for connector arrows). */
  byFigma: Map<string, TreeNode>
}

/** Marks a progress-bar segment as filled (1) or empty (0); rows of segments collapse into one bar. */
const SEGMENT = Symbol('segment')

function componentName(n: FigmaNode, src: Source): string {
  const meta = n.componentId ? src.components[n.componentId] : undefined
  const set = meta?.componentSetId ? src.componentSets[meta.componentSetId]?.name : undefined
  return [set, meta?.name, n.name].filter(Boolean).join(' / ')
}

function kindOf(n: FigmaNode, ctx: Ctx): Kind | null {
  if (n.type === 'TEXT' || n.type === 'VECTOR') return null
  const name = componentName(n, ctx.src).toLowerCase()
  for (const [re, kind] of KIND_RULES) if (re.test(name)) return kind
  return null
}

function nextId(ctx: Ctx, name: string): string {
  const base = `${ctx.screenId}/${slug(name)}`
  let id = base
  let i = 2
  while (ctx.used.has(id)) id = `${base}-${i++}`
  ctx.used.add(id)
  ctx.stats.nodes += 1
  return id
}

function issue(ctx: Ctx, kind: ImportIssueKind, n: FigmaNode, message: string, nodeId?: string, severity: 'warning' | 'info' = 'info') {
  ctx.issues.push({ kind, severity, message, screenId: ctx.screenId, nodeId, figmaId: n.id, figmaName: n.name })
}

/** Visible TEXT descendants in reading order. */
function texts(n: FigmaNode): FigmaNode[] {
  const out: FigmaNode[] = []
  walk(n, (c) => {
    if (c.type === 'TEXT' && c.characters?.trim()) out.push(c)
  })
  return out.sort((a, b) => box(a).y - box(b).y || box(a).x - box(b).x)
}
const textOf = (n: FigmaNode) => (n.characters ?? '').trim()

function isIconLike(n: FigmaNode): boolean {
  const b = box(n)
  if (/\bicon\b|^ic[_ -]|\/icon|glyph|symbol/i.test(n.name) && b.width <= 64 && b.height <= 64) return true
  if (['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'POLYGON'].includes(n.type)) return b.width <= 48 && b.height <= 48
  if (['FRAME', 'GROUP', 'INSTANCE', 'COMPONENT'].includes(n.type) && b.width <= 40 && b.height <= 40 && b.width > 0) {
    let onlyVectors = true
    walk(n, (c) => {
      if (c !== n && !['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'POLYGON', 'ELLIPSE', 'RECTANGLE', 'LINE', 'GROUP', 'FRAME', 'INSTANCE'].includes(c.type)) onlyVectors = false
      if (c.type === 'TEXT') onlyVectors = false
    })
    return onlyVectors && !!n.children?.length
  }
  return false
}

function isIllustration(n: FigmaNode): boolean {
  const b = box(n)
  if (b.width < 80 || b.height < 80) return false
  if (['VECTOR', 'BOOLEAN_OPERATION'].includes(n.type)) return true
  if (!n.children?.length) return false
  let vectors = 0
  let other = 0
  walk(n, (c) => {
    if (c === n) return
    if (['VECTOR', 'BOOLEAN_OPERATION', 'ELLIPSE', 'STAR', 'POLYGON', 'LINE'].includes(c.type)) vectors++
    else if (c.type === 'TEXT' || c.type === 'INSTANCE') other++
  })
  return vectors >= 3 && other === 0
}

/** Icons inside a node, left to right, mapped to glyph names. */
function iconsIn(n: FigmaNode, ctx: Ctx): { name: string; x: number }[] {
  const out: { name: string; x: number }[] = []
  const visit = (c: FigmaNode) => {
    if (!visible(c)) return
    if (c !== n && isIconLike(c)) {
      out.push({ name: glyph(c, ctx), x: box(c).x })
      return
    }
    for (const k of c.children ?? []) visit(k)
  }
  visit(n)
  return out.sort((a, b) => a.x - b.x)
}

function glyph(n: FigmaNode, ctx: Ctx): string {
  const name = iconNameFor(n.name, componentName(n, ctx.src))
  if (name) return name
  issue(ctx, 'icon', n, `No Layr glyph matches icon "${n.name}"; used help-circle`)
  return 'help-circle'
}

function textRole(size: number, weight: number): TextRole {
  if (size >= 32) return 'display'
  if (size >= 24) return 'title'
  if (size >= 19) return 'headline'
  if (size >= 17 && weight >= 600) return 'headline'
  if (size >= 15) return 'body'
  if (size >= 13) return weight >= 500 ? 'label' : 'body'
  return 'caption'
}

function toneOf(c: FigmaColor | null, ctx: Ctx): string | undefined {
  if (!c) return undefined
  const { h, s, l } = hsl(c)
  if (l < 0.22 || l > 0.92) return undefined // near-black / near-white ink, whatever its tint
  if (s < 0.2) return l > 0.3 && l < 0.8 ? 'muted' : undefined
  if (ctx.primary && colorDistance(toHex(c), ctx.primary) < 60) return 'primary'
  if (s > 0.4 && (h < 15 || h > 345)) return 'danger'
  if (s > 0.3 && h > 90 && h < 165) return 'success'
  return 'primary'
}

/** Words that make coloured text a link rather than emphasis. */
const LINK_WORDS = /forgot|sign ?(in|up)|log ?(in|out)|account|learn more|see (all|more)|view|resend|skip|terms|privacy|policy|request|suggest|edit|change|help|more|back|cancel|retry|try again/i

function textNode(n: FigmaNode, ctx: Ctx): TreeNode {
  const st = n.style ?? {}
  const role = textRole(st.fontSize ?? 16, st.fontWeight ?? 400)
  const tone = toneOf(solidFill(n), ctx)
  const align = st.textAlignHorizontal === 'CENTER' ? 'center' : st.textAlignHorizontal === 'RIGHT' ? 'end' : undefined
  const text = textOf(n)
  const linkLike =
    tone === 'primary' &&
    (role === 'body' || role === 'label' || role === 'caption') &&
    text.length <= 48 &&
    (!!linkOf(n) || LINK_WORDS.test(text))
  if (linkLike || st.textDecoration === 'UNDERLINE') {
    return { id: nextId(ctx, n.name || text), component: 'Link', text, ...(align ? { align } : {}) }
  }
  return {
    id: nextId(ctx, n.name || text),
    component: 'Text',
    text,
    ...(role !== 'body' ? { role } : {}),
    ...(tone && tone !== 'default' ? { tone } : {}),
    ...(align ? { align } : {}),
  }
}

function imageNode(n: FigmaNode, ctx: Ctx, why: string): TreeNode {
  const b = box(n)
  const ratio = b.height ? b.width / b.height : 1
  const options: [string, number][] = [['1:1', 1], ['4:3', 4 / 3], ['16:9', 16 / 9], ['3:4', 3 / 4]]
  const [aspect, r] = options.reduce((best, o) => (Math.abs(Math.log(ratio / o[1])) < Math.abs(Math.log(ratio / best[1])) ? o : best))
  const circle = n.type === 'ELLIPSE' || (n.cornerRadius ?? 0) >= Math.min(b.width, b.height) / 2 - 1
  const id = nextId(ctx, n.name || 'image')
  ctx.stats.imagePlaceholders += 1
  issue(ctx, 'image-placeholder', n, `${why} imported as an Image placeholder (images aren't downloaded yet)`, id)
  return {
    id,
    component: 'Image',
    alt: n.name.replace(/[-_]+/g, ' ').trim() || 'Image',
    width: Math.round(b.width),
    ...(Math.abs(Math.log(ratio / r)) < 0.15 ? { aspect } : { height: Math.round(b.height) }),
    ...(circle ? { shape: 'circle' } : (n.cornerRadius ?? 0) > 0 ? {} : { shape: 'square' }),
  }
}

/** Props from component properties / names: e.g. "State=Disabled, Variant=Outlined". */
function variantText(n: FigmaNode, ctx: Ctx): string {
  const props = Object.entries(n.componentProperties ?? {})
    .filter(([, v]) => !v.type || v.type === 'VARIANT' || v.type === 'BOOLEAN')
    .map(([k, v]) => `${k.replace(/#.*$/, '')}=${String(v.value)}`)
    .join(' ')
  return `${componentName(n, ctx.src)} ${props}`.toLowerCase()
}

function isOn(v: string): boolean {
  for (const [, key, value] of v.matchAll(/([a-z][a-z ]*?)\s*=\s*([a-z0-9]+)/g)) {
    const k = key!.trim()
    if (/^(selected|checked|on|active|toggled|value|is selected|is checked)$/.test(k)) return /^(true|on|yes|checked|selected|1)$/.test(value!)
    if (k === 'state' && /^(selected|checked|on|active)$/.test(value!)) return true
  }
  return /(checked|selected|\bon\b|true|active|enabled=true)/.test(v) && !/(unchecked|unselected|\boff\b|false|inactive)/.test(v)
}

function buildComponent(kind: Kind, n: FigmaNode, ctx: Ctx): TreeNode | null {
  const t = texts(n)
  const v = variantText(n, ctx)
  const b = box(n)
  ctx.stats.components += 1
  switch (kind) {
    case 'Button': {
      const fill = solidFill(n)
      let variant: string
      if (/destructive|danger|error|delete/.test(v)) variant = 'danger'
      else if (/\btext\b|tertiary|ghost|plain|borderless|link/.test(v)) variant = 'tertiary'
      else if (/outline|secondary|tonal|elevated|stroke|gray|grey|neutral/.test(v)) variant = 'secondary'
      else if (/filled|primary|contained|solid/.test(v)) variant = 'primary'
      else variant = fill && isSaturated(fill) ? 'primary' : hasStroke(n) || fill ? 'secondary' : 'tertiary'
      const icon = iconsIn(n, ctx)[0]
      const label = t.map(textOf).join(' ') || n.name
      return {
        id: nextId(ctx, n.name),
        component: 'Button',
        label,
        ...(variant !== 'primary' ? { variant } : {}),
        ...(b.height && b.height < 36 ? { size: 'sm' } : b.height > 54 ? { size: 'lg' } : {}),
        ...(icon ? { icon: icon.name } : {}),
        ...(/disabled/.test(v) ? { disabled: true } : {}),
      }
    }
    case 'IconButton':
      return { id: nextId(ctx, n.name), component: 'IconButton', icon: iconsIn(n, ctx)[0]?.name ?? glyph(n, ctx), label: n.name }
    case 'TextField': {
      const all = t.map(textOf)
      const inputBox = kids(n).find((c) => (c.fills ?? []).some(visiblePaint) || hasStroke(c)) ?? n
      const above = t.filter((x) => box(x).y + box(x).height <= box(inputBox).y + 2 && inputBox !== n).map(textOf)
      const inside = all.filter((x) => !above.includes(x))
      const blob = `${v} ${all.join(' ')}`.toLowerCase()
      const kindProp = /password/.test(blob) ? 'password' : /e-?mail/.test(blob) ? 'email' : /search/.test(blob) ? 'search' : /area|multiline/.test(blob) ? 'multiline' : undefined
      const icons = iconsIn(n, ctx)
      const label = above[0] ?? (inside.length >= 2 ? inside[0] : undefined)
      const placeholder = above.length ? inside[0] : inside.length >= 2 ? inside[1] : inside[0]
      const helper = above.length ? inside[1] : inside[2]
      return {
        id: nextId(ctx, n.name),
        component: 'TextField',
        ...(label ? { label } : {}),
        ...(placeholder ? { placeholder } : {}),
        ...(helper ? { helper } : {}),
        ...(kindProp ? { kind: kindProp } : {}),
        ...(icons[0] && icons[0].x < b.x + b.width / 2 && kindProp !== 'search' ? { leadingIcon: icons[0].name } : {}),
        ...(icons.at(-1) && icons.at(-1)!.x > b.x + b.width / 2 && kindProp !== 'password' ? { trailingIcon: icons.at(-1)!.name } : {}),
      }
    }
    case 'Checkbox':
    case 'Switch':
    case 'Radio':
      return { id: nextId(ctx, n.name), component: kind, label: t.map(textOf).join(' ') || n.name, ...(isOn(v) ? { checked: true } : {}) }
    case 'Select':
      return { id: nextId(ctx, n.name), component: 'Select', ...(t[1] ? { label: textOf(t[0]!), value: textOf(t[1]) } : t[0] ? { value: textOf(t[0]) } : {}) }
    case 'Slider':
      return { id: nextId(ctx, n.name), component: 'Slider', value: 50, ...(t[0] ? { label: textOf(t[0]) } : {}) }
    case 'SegmentedControl': {
      const options = t.map(textOf)
      const segs = kids(n)
      const sel = segs.findIndex((s) => isOn(variantText(s, ctx)) || (solidFill(s) && segs.some((o) => !solidFill(o))))
      return { id: nextId(ctx, n.name), component: 'SegmentedControl', options, ...(sel > 0 ? { selected: sel } : {}) }
    }
    case 'Bar': {
      const atBottom = b.y - ctx.screenBox.y > ctx.screenBox.height * 0.7
      const named = /tab ?bar|bottom/.test(v)
      if (atBottom || (named && !/app ?bar|top ?bar|header/.test(v))) {
        const items = kids(n)
          .map((c) => ({ label: texts(c).map(textOf)[0], icon: iconsIn(c, ctx)[0]?.name ?? (isIconLike(c) ? glyph(c, ctx) : undefined), c }))
          .filter((i) => i.label || i.icon)
        const sel = items.findIndex((i) => isOn(variantText(i.c, ctx)))
        return {
          id: nextId(ctx, n.name),
          component: 'TabBar',
          items: items.map((i) => ({ icon: i.icon ?? 'home', label: i.label ?? '' })),
          ...(sel > 0 ? { selected: sel } : {}),
        }
      }
      const largest = [...t].sort((a, c) => (c.style?.fontSize ?? 0) - (a.style?.fontSize ?? 0))[0]
      const icons = iconsIn(n, ctx)
      const leading = icons.find((i) => i.x < b.x + b.width * 0.25)
      const trailing = icons.filter((i) => i !== leading && i.x > b.x + b.width * 0.5).map((i) => i.name)
      return {
        id: nextId(ctx, n.name),
        component: 'TopBar',
        ...(largest ? { title: textOf(largest) } : {}),
        ...(leading ? { leading: leading.name } : {}),
        ...(trailing.length ? { trailing } : {}),
        ...((largest?.style?.fontSize ?? 0) >= 28 ? { large: true } : {}),
      }
    }
    case 'Tabs': {
      const items = t.map(textOf)
      return items.length ? { id: nextId(ctx, n.name), component: 'Tabs', items } : null
    }
    case 'ListItem': {
      const icons = iconsIn(n, ctx)
      const leading = icons.find((i) => i.x < b.x + b.width * 0.3)
      const right = icons.find((i) => i !== leading && i.x > b.x + b.width * 0.6)
      let trailing: string | undefined
      let checked: boolean | undefined
      walk(n, (c) => {
        if (c === n || trailing) return
        const k = kindOf(c, ctx)
        if (k === 'Switch' || k === 'Checkbox') {
          trailing = k.toLowerCase()
          checked = isOn(variantText(c, ctx))
        }
      })
      if (!trailing && right) trailing = /chevron|arrow|forward|next/.test(right.name) ? 'chevron' : undefined
      const rightText = t.find((x) => box(x).x > b.x + b.width * 0.6 && t.length > 1)
      if (!trailing && rightText) trailing = textOf(rightText)
      const main = t.filter((x) => x !== rightText).map(textOf)
      return {
        id: nextId(ctx, n.name),
        component: 'ListItem',
        title: main[0] ?? n.name,
        ...(main[1] ? { subtitle: main[1] } : {}),
        ...(leading ? { leading: leading.name } : {}),
        ...(trailing ? { trailing } : {}),
        ...(checked ? { checked } : {}),
      }
    }
    case 'Avatar':
      return { id: nextId(ctx, n.name), component: 'Avatar', name: t[0] ? textOf(t[0]) : n.name, ...(b.width <= 32 ? { size: 'sm' } : b.width >= 56 ? { size: 'lg' } : {}) }
    case 'Badge':
      return { id: nextId(ctx, n.name), component: 'Badge', text: t.map(textOf).join(' ') || n.name, ...(isOn(v) ? { tone: 'primary' } : {}) }
    case 'ProgressRing':
      return { id: nextId(ctx, n.name), component: 'ProgressRing', value: 0.6, ...(t[0] ? { label: textOf(t[0]) } : {}) }
    case 'ProgressBar': {
      let fill: FigmaColor | null = null
      walk(n, (c) => {
        fill ??= solidFill(c)
      })
      const strong = !!fill && isSaturated(fill) && hsl(fill).l < 0.6
      return { id: nextId(ctx, n.name), component: 'ProgressBar', value: 0.5, ...(t[0] ? { label: textOf(t[0]) } : {}), [SEGMENT]: strong ? 1 : 0 } as TreeNode
    }
    case 'Pagination': {
      const dots = kids(n)
      const widest = dots.reduce((best, d, i) => (box(d).width > box(dots[best]!).width + 0.5 ? i : best), 0)
      const coloured = dots.findIndex((d) => {
        const f = solidFill(d)
        return !!f && isSaturated(f)
      })
      const current = (coloured >= 0 ? coloured : widest) + 1
      return { id: nextId(ctx, n.name), component: 'Pagination', steps: Math.max(2, dots.length), current }
    }
    case 'Divider':
      return { id: nextId(ctx, n.name), component: 'Divider' }
    case 'List':
    case 'Card':
      ctx.stats.components -= 1
      return null // containers: handled by the caller
  }
}

/** Children fill the cross axis (Figma FILL / STRETCH); text always counts. */
function fillsCross(c: FigmaNode, row: boolean): boolean {
  return c.type === 'TEXT' || (row ? c.layoutSizingVertical === 'FILL' : c.layoutSizingHorizontal === 'FILL') || c.layoutAlign === 'STRETCH'
}

/** Whether the converted parent Stack stretches its children (Layr column default). */
function parentStretches(parent: FigmaNode): boolean {
  const row = parent.layoutMode === 'HORIZONTAL'
  return kids(parent).every((c) => fillsCross(c, row))
}

/** Layout of a child inside an auto-layout parent. */
function childLayout(c: FigmaNode, parent: FigmaNode): TreeNode['layout'] | undefined {
  if (parent.layoutMode !== 'HORIZONTAL' && parent.layoutMode !== 'VERTICAL') return undefined
  const row = parent.layoutMode === 'HORIZONTAL'
  const out: NonNullable<TreeNode['layout']> = {}
  if (c.layoutGrow === 1 || (row ? c.layoutSizingHorizontal === 'FILL' : c.layoutSizingVertical === 'FILL')) out.grow = true
  if (c.type !== 'TEXT' && fillsCross(c, row) && !parentStretches(parent)) out.align = 'stretch'
  return Object.keys(out).length ? out : undefined
}

const JUSTIFY = { MIN: undefined, CENTER: 'center', MAX: 'end', SPACE_BETWEEN: 'between' } as const
const ALIGN = { MIN: 'start', CENTER: 'center', MAX: 'end', BASELINE: 'center' } as const

function snap(ctx: Ctx, px: number): SpaceToken {
  const t = nearestToken(px)
  if (Math.abs(SPACE[t] - px) > 4) ctx.roundedSpacing += 1
  return t
}

function paddingOf(ctx: Ctx, top: number, right: number, bottom: number, left: number): TreeNode['padding'] {
  const v = snap(ctx, Math.round((top + bottom) / 2))
  const h = snap(ctx, Math.round(Math.min(left, right)))
  if (v === 'none' && h === 'none') return undefined
  return v === h ? v : [v, h]
}

/** Card when a frame paints a surface (fill or stroke) with rounded corners. */
function surfaceOf(n: FigmaNode, ctx: Ctx): { card: boolean; surface?: string } {
  const fill = solidFill(n)
  const rounded = (n.cornerRadius ?? 0) > 0
  if (!fill && !hasStroke(n)) return { card: false }
  if (fill && ctx.primary && colorDistance(toHex(fill), ctx.primary) < 60) return { card: rounded, surface: 'primary' }
  const white = fill && hsl(fill).l > 0.97
  if (rounded && (hasStroke(n) || !white)) return { card: true }
  if (fill && !white && !rounded) return { card: false, surface: 'muted' }
  return { card: false }
}

/** Convert a node, then attach its prototype link (if any) to whatever it became. */
function convert(n: FigmaNode, ctx: Ctx, parent: FigmaNode | null, isRoot = false): TreeNode | null {
  const out = convertNode(n, ctx, parent, isRoot)
  if (out) ctx.byFigma.set(n.id, out)
  if (out && parent && !isRoot && out.component !== 'Spacer') {
    const layout = childLayout(n, parent)
    if (layout) out.layout = { ...layout, ...(out.layout ?? {}) }
    // A fixed-width image keeps its Figma width unless it stretches.
    const stretches = out.layout?.align === 'stretch' || (parent.layoutMode === 'VERTICAL' && parentStretches(parent))
    if (out.component === 'Image' && stretches) delete out.width
  }
  if (out && !isRoot && !ctx.links.some((l) => l.node === out)) {
    const link = linkOf(n)
    if (link) ctx.links.push({ node: out, ...link, figma: n })
  }
  return out
}

function convertNode(n: FigmaNode, ctx: Ctx, parent: FigmaNode | null, isRoot = false): TreeNode | null {
  if (!visible(n)) return null
  if (!isRoot && CHROME.test(n.name)) return null
  const b = box(n)

  if (n.type === 'TEXT') return textOf(n) ? textNode(n, ctx) : null
  if (n.type === 'LINE' || ((n.type === 'RECTANGLE' || n.type === 'VECTOR') && Math.min(b.width, b.height) <= 2 && Math.max(b.width, b.height) > 24)) {
    return { id: nextId(ctx, n.name || 'divider'), component: 'Divider' }
  }

  let kind = isRoot ? null : kindOf(n, ctx)
  // "Header" / "Navigation bar" frames are bars only at the top or bottom edge of the screen.
  if (kind === 'Bar') {
    const top = b.y - ctx.screenBox.y
    const nearEdge = top < ctx.screenBox.height * 0.15 || top + b.height > ctx.screenBox.height * 0.8
    if (!nearEdge || b.height > 140) kind = null
  }
  if (kind) {
    const built = buildComponent(kind, n, ctx)
    if (built) {
      return built
    }
  }

  // A small round photo (often wrapped in a group) is an avatar.
  const photo = !isRoot && Math.max(b.width, b.height) <= 72 && Math.abs(b.width - b.height) <= 2 ? roundPhoto(n) : null
  if (photo) {
    return { id: nextId(ctx, n.name === 'image' ? 'avatar' : n.name), component: 'Avatar', ...(b.width <= 32 ? { size: 'sm' } : b.width >= 56 ? { size: 'lg' } : {}) }
  }
  if (!isRoot && hasImageFill(n) && !n.children?.length) return imageNode(n, ctx, `Image fill "${n.name}"`)
  if (!isRoot && isIconLike(n)) return { id: nextId(ctx, n.name || 'icon'), component: 'Icon', name: glyph(n, ctx) }
  if (!isRoot && isIllustration(n)) return imageNode(n, ctx, `Vector illustration "${n.name}"`)
  if (!isRoot && hasImageFill(n)) return imageNode(n, ctx, `Image fill "${n.name}"`)

  if (!n.children?.length && n.type === 'FRAME' && !solidFill(n) && !hasStroke(n) && parent && (parent.layoutMode === 'VERTICAL' || parent.layoutMode === 'HORIZONTAL')) {
    // Empty frames in auto layout are spacing: flexible ones push siblings apart.
    const layout = childLayout(n, parent)
    if (layout?.grow) return { id: nextId(ctx, 'spacer'), component: 'Spacer', layout: { grow: true } }
    const size = parent.layoutMode === 'VERTICAL' ? b.height : b.width
    return size >= 4 ? { id: nextId(ctx, 'spacer'), component: 'Spacer', size: snap(ctx, size) } : null
  }
  if (!n.children?.length) {
    // Shapes with no content are decoration (backgrounds, blobs): Layr's design system draws surfaces.
    if (['RECTANGLE', 'ELLIPSE', 'VECTOR', 'STAR', 'POLYGON', 'BOOLEAN_OPERATION', 'FRAME'].includes(n.type)) {
      if (b.width * b.height > 4000) issue(ctx, 'skipped', n, `Decorative ${n.type.toLowerCase()} "${n.name}" skipped`)
      return null
    }
    return null
  }

  const container = convertContainer(n, ctx, isRoot, kind === 'Card', kind === 'List')
  if (!container) return null
  return container
}

function linkOf(n: FigmaNode): { dest?: string; back?: boolean } | null {
  if (n.transitionNodeID) return { dest: n.transitionNodeID }
  for (const r of n.reactions ?? []) {
    for (const a of [r.action, ...(r.actions ?? [])]) {
      if (!a) continue
      if (a.type === 'BACK') return { back: true }
      if (a.type === 'NODE' && a.destinationId && (!a.navigation || a.navigation === 'NAVIGATE' || a.navigation === 'SWAP')) {
        return { dest: a.destinationId }
      }
    }
  }
  return null
}

function convertContainer(n: FigmaNode, ctx: Ctx, isRoot: boolean, forceCard: boolean, isList: boolean): TreeNode | null {
  let children = kids(n)
  const nb = box(n)
  // A rectangle covering the frame is its background, not content.
  let bgSource: FigmaNode = n
  if (n.layoutMode !== 'HORIZONTAL' && n.layoutMode !== 'VERTICAL') {
    const bg = children.find((c) => {
      const cb = box(c)
      return !c.children?.length && !hasImageFill(c) && ['RECTANGLE', 'FRAME', 'VECTOR'].includes(c.type) && cb.width * cb.height >= nb.width * nb.height * 0.85
    })
    if (bg) {
      children = children.filter((c) => c !== bg)
      bgSource = { ...n, fills: bg.fills, strokes: bg.strokes, cornerRadius: bg.cornerRadius ?? n.cornerRadius }
    }
  }
  if (isRoot) children = children.filter((c) => !CHROME.test(c.name))
  if (n.layoutMode !== 'HORIZONTAL' && n.layoutMode !== 'VERTICAL' && n.layoutMode !== 'GRID') children = wrapBackgrounds(children)

  const absolute = children.filter((c) => c.layoutPositioning === 'ABSOLUTE')
  for (const a of absolute) issue(ctx, 'absolute', a, `"${a.name}" is absolutely positioned in Figma; placed in the flow`)

  const surface = isRoot ? { card: false } : surfaceOf(bgSource, ctx)
  const component: 'List' | 'Card' | 'Stack' = isList ? 'List' : forceCard || surface.card || BACKDROP.has(n) ? 'Card' : 'Stack'

  let node: TreeNode
  // Phone frames reserve room for the status bar / home indicator that Layr draws itself.
  const phoneRoot = isRoot && nb.width < 600
  if (n.layoutMode === 'HORIZONTAL' || n.layoutMode === 'VERTICAL' || n.layoutMode === 'GRID') {
    const kidsOut = children.map((c) => convert(c, ctx, n)).filter((c): c is TreeNode => !!c)
    // On phone screens measure from real content, since Layr draws the status bar and home indicator.
    const content = children.filter((c) => box(c).height > 0)
    const firstTop = content.length ? Math.min(...content.map((c) => box(c).y)) - nb.y : (n.paddingTop ?? 0)
    const lastBottom = content.length ? nb.y + nb.height - Math.max(...content.map((c) => box(c).y + box(c).height)) : (n.paddingBottom ?? 0)
    const topPad = phoneRoot ? Math.max(0, firstTop - 54) : (n.paddingTop ?? 0)
    const bottomPad = phoneRoot ? Math.max(0, lastBottom - 34) : (n.paddingBottom ?? 0)
    const pad = paddingOf(ctx, topPad, n.paddingRight ?? 0, bottomPad, n.paddingLeft ?? 0)
    if (n.layoutMode === 'GRID') {
      node = { id: nextId(ctx, n.name), component: 'Grid', columns: n.gridColumnCount ?? 2, gap: snap(ctx, n.itemSpacing ?? 0), ...(pad ? { padding: pad } : {}), children: kidsOut as unknown as string[] }
    } else {
      const row = n.layoutMode === 'HORIZONTAL'
      const justify = JUSTIFY[n.primaryAxisAlignItems ?? 'MIN']
      const figmaAlign = ALIGN[n.counterAxisAlignItems ?? 'MIN']
      // Layr defaults: a column stretches its children, a row centres them.
      const align = parentStretches(n) ? (row ? 'stretch' : undefined) : row ? (figmaAlign === 'center' ? undefined : figmaAlign) : figmaAlign
      const isList = component === 'List'
      node = {
        id: nextId(ctx, n.name),
        component,
        ...(!isList && row ? { direction: 'row' } : {}),
        ...(!isList ? { gap: (n.itemSpacing ?? 0) > 0 ? snap(ctx, n.itemSpacing!) : 'none' } : {}),
        ...(!isList && pad ? { padding: pad } : component === 'Card' ? { padding: 'none' } : {}),
        ...(!isList && justify ? { justify } : {}),
        ...(component === 'Stack' && align ? { align } : {}),
        ...(n.layoutWrap === 'WRAP' ? { wrap: true } : {}),
        ...(surface.surface && !isList ? { surface: surface.surface } : {}),
        children: kidsOut as unknown as string[],
      }
    }
  } else {
    node = inferLayout(n, children, ctx, isRoot, component, surface.surface)
  }

  const out = node.children as unknown as TreeNode[]
  if (!out.length && !isRoot) return null
  // A plain wrapper around one thing adds nothing.
  if (!isRoot && node.component === 'Stack' && out.length === 1 && !node.padding && !node.surface) {
    ctx.used.delete(node.id)
    ctx.stats.nodes -= 1
    return out[0]!
  }
  return node
}

/** The node itself, or its only visible content, is a circle (or circle-clipped shape) filled with an image. */
function roundPhoto(n: FigmaNode): FigmaNode | null {
  let node = n
  while (['GROUP', 'FRAME'].includes(node.type) && kids(node).length === 1 && !hasImageFill(node)) node = kids(node)[0]!
  if (!hasImageFill(node) || node.children?.length) return null
  const b = box(node)
  const round = node.type === 'ELLIPSE' || (node.cornerRadius ?? 0) >= Math.min(b.width, b.height) / 2 - 1
  return round ? node : null
}

/** Containers made from a background shape (see wrapBackgrounds). */
const BACKDROP = new WeakSet<FigmaNode>()

/**
 * Hand-placed designs often draw a card as a shape *behind* its content instead of a frame
 * around it. Turn each such shape into a container holding the siblings that sit on it, so
 * the content isn't read as one long row. A coloured pill behind one label is a button.
 */
function wrapBackgrounds(children: FigmaNode[]): FigmaNode[] {
  const area = (c: FigmaNode) => box(c).width * box(c).height
  const isBackdrop = (c: FigmaNode) =>
    !c.children?.length && !hasImageFill(c) && ['RECTANGLE', 'FRAME'].includes(c.type) && (!!solidFill(c) || hasStroke(c)) && box(c).width >= 60 && box(c).height >= 28
  const on = (c: FigmaNode, bg: FigmaNode) => {
    const a = box(c)
    const b = box(bg)
    const cx = a.x + a.width / 2
    const cy = a.y + a.height / 2
    return area(c) < area(bg) && cx >= b.x && cx <= b.x + b.width && cy >= b.y && cy <= b.y + b.height
  }
  let list = [...children]
  for (const bg of list.filter(isBackdrop).sort((a, b) => area(b) - area(a))) {
    if (!list.includes(bg)) continue // already inside a bigger card
    const members = list.filter((c) => c !== bg && on(c, bg))
    if (!members.length) continue
    const fill = solidFill(bg)
    const label = members.filter((m) => m.type === 'TEXT')
    const pill = label.length === 1 && members.every((m) => m.type === 'TEXT' || isIconLike(m)) && box(bg).height <= 64 && ((fill && isSaturated(fill)) || hasStroke(bg))
    const group: FigmaNode = {
      id: bg.id,
      name: pill ? `${bg.name} button` : bg.name,
      type: 'FRAME',
      fills: bg.fills,
      strokes: bg.strokes,
      cornerRadius: bg.cornerRadius,
      absoluteBoundingBox: bg.absoluteBoundingBox,
      layoutMode: 'NONE',
      reactions: bg.reactions ?? members.find((m) => linkOf(m))?.reactions,
      children: members,
    }
    if (!pill) BACKDROP.add(group)
    list = [...list.filter((c) => c !== bg && !members.includes(c)), group]
  }
  return list
}

/** A row of progress segments (step indicator) becomes one bar: filled / total. */
function collapseSegments(n: TreeNode): TreeNode {
  const kids = (n.children ?? []) as unknown as TreeNode[]
  if (!kids.length) return n
  const segs = kids.filter((k) => k.component === 'ProgressBar' && SEGMENT in k)
  if (n.component === 'Stack' && n.direction === 'row' && segs.length >= 2 && segs.length === kids.length) {
    const filled = segs.reduce((sum, k) => sum + ((k as unknown as Record<symbol, number>)[SEGMENT] ?? 0), 0)
    return { id: segs[0]!.id, component: 'ProgressBar', value: Math.round((Math.max(filled, 1) / segs.length) * 100) / 100, ...(n.layout ? { layout: n.layout } : {}) }
  }
  const next = kids.map(collapseSegments)
  // Segments laid out directly in the parent: merge consecutive ones in place.
  const merged: TreeNode[] = []
  for (let i = 0; i < next.length; i++) {
    const run: TreeNode[] = []
    while (i < next.length && next[i]!.component === 'ProgressBar' && SEGMENT in next[i]! && n.direction === 'row') run.push(next[i++]!)
    if (run.length >= 2) {
      const filled = run.reduce((sum, k) => sum + ((k as unknown as Record<symbol, number>)[SEGMENT] ?? 0), 0)
      merged.push({ id: run[0]!.id, component: 'ProgressBar', value: Math.round((Math.max(filled, 1) / run.length) * 100) / 100 })
    } else merged.push(...run)
    if (i < next.length) merged.push(next[i]!)
  }
  return { ...n, children: merged as unknown as string[] }
}

/** No auto layout: rebuild structure from positions (rows by vertical overlap). */
function inferLayout(n: FigmaNode, children: FigmaNode[], ctx: Ctx, isRoot: boolean, component: 'List' | 'Card' | 'Stack', surface?: string): TreeNode {
  const nb = box(n)
  const items = children.filter((c) => box(c).width > 0 || c.type === 'TEXT').sort((a, b) => box(a).y - box(b).y || box(a).x - box(b).x)
  ctx.stats.inferredLayouts += 1
  if (items.length > 1) issue(ctx, 'inferred-layout', n, `"${n.name}" has no auto layout; structure inferred from positions`)

  // Rows: items whose vertical ranges overlap by more than half the smaller height.
  const rows: FigmaNode[][] = []
  for (const it of items) {
    const ib = box(it)
    const row = rows.find((r) =>
      r.some((o) => {
        const ob = box(o)
        const overlap = Math.min(ib.y + ib.height, ob.y + ob.height) - Math.max(ib.y, ob.y)
        return overlap > Math.min(ib.height, ob.height) * 0.5
      }),
    )
    if (row) row.push(it)
    else rows.push([it])
  }
  for (const r of rows) r.sort((a, b) => box(a).x - box(b).x)

  const rowBox = (r: FigmaNode[]) => {
    const top = Math.min(...r.map((c) => box(c).y))
    const bottom = Math.max(...r.map((c) => box(c).y + box(c).height))
    return { top, bottom }
  }
  const gaps = rows.slice(1).map((r, i) => Math.max(0, rowBox(r).top - rowBox(rows[i]!).bottom))
  const sorted = [...gaps].sort((a, b) => a - b)
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)]! : 0
  const gapToken = snap(ctx, median)

  // Grid: several multi-item rows with the same count and similar widths.
  const multi = rows.filter((r) => r.length > 1)
  // Each column holds the same kind of thing at a similar width (cards, tiles), not label | value pairs.
  const alike = (col: FigmaNode[]) => {
    const w = col.map((c) => box(c).width)
    return col.every((c) => c.type === col[0]!.type) && Math.max(...w) <= Math.min(...w) * 1.5
  }
  const sameCount =
    multi.length >= 2 &&
    multi.every((r) => r.length === multi[0]!.length) &&
    multi[0]!.every((_, i) => alike(multi.map((r) => r[i]!))) &&
    multi[0]!.every((c, i) => i === 0 || box(c).width <= box(multi[0]![0]!).width * 1.5 && box(multi[0]![0]!).width <= box(c).width * 1.5)

  const out: TreeNode[] = []
  let gridRun: FigmaNode[][] = []
  const flushGrid = () => {
    if (!gridRun.length) return
    if (gridRun.length >= 2 && sameCount) {
      const cells = gridRun.flat().map((c) => convert(c, ctx, null)).filter((c): c is TreeNode => !!c)
      const hGap = Math.max(0, box(gridRun[0]![1]!).x - (box(gridRun[0]![0]!).x + box(gridRun[0]![0]!).width))
      out.push({ id: nextId(ctx, `${n.name} grid`), component: 'Grid', columns: gridRun[0]!.length, gap: snap(ctx, hGap), children: cells as unknown as string[] })
    } else {
      for (const r of gridRun) out.push(rowNode(r))
    }
    gridRun = []
  }
  const rowNode = (r: FigmaNode[]): TreeNode => {
    const converted = r.map((c) => convert(c, ctx, null)).filter((c): c is TreeNode => !!c)
    const hGaps = r.slice(1).map((c, i) => box(c).x - (box(r[i]!).x + box(r[i]!).width))
    // Items hugging opposite edges (Back … Next) are spread apart.
    const first = box(r[0]!)
    const last = box(r.at(-1)!)
    const edge = nb.width * 0.15
    const hugsEdges = first.x - nb.x < edge && nb.x + nb.width - (last.x + last.width) < edge && Math.max(...hGaps) > nb.width * 0.1
    const spread = (r.length === 2 && hGaps[0]! > nb.width * 0.25) || (r.length >= 2 && hugsEdges)
    // Wide items splitting the row between them (Back | Next) share its width.
    const covers = last.x + last.width - first.x >= nb.width * 0.8 && r.every((c) => box(c).width >= Math.max(80, nb.width * 0.25))
    if (covers && !spread) {
      for (const c of converted) if (c.component !== 'Spacer') c.layout = { ...(c.layout ?? {}), grow: true }
    }
    // An avatar next to a name shows that person's initials.
    const avatar = converted[0]?.component === 'Avatar' && !converted[0].name ? converted[0] : undefined
    if (avatar) {
      const name = r.slice(1).flatMap(texts).map(textOf)[0]
      if (name) avatar.name = name
    }
    return {
      id: nextId(ctx, `${n.name} row`),
      component: 'Stack',
      direction: 'row',
      gap: snap(ctx, Math.max(0, Math.min(...hGaps))),
      ...(spread ? { justify: 'between' } : {}),
      children: converted as unknown as string[],
    }
  }

  rows.forEach((r, i) => {
    // A big jump between rows on a screen is a pushed-down footer: a growing spacer.
    if (i > 0 && isRoot && gaps[i - 1]! > Math.max(96, median * 3)) {
      flushGrid()
      out.push({ id: nextId(ctx, 'push'), component: 'Spacer', layout: { grow: true } })
    }
    if (r.length > 1 && sameCount && multi.includes(r)) {
      gridRun.push(r)
      return
    }
    flushGrid()
    if (r.length === 1) {
      const c = convert(r[0]!, ctx, null)
      if (c) {
        const cb = box(r[0]!)
        const centred = Math.abs(cb.x + cb.width / 2 - (nb.x + nb.width / 2)) < 4 && cb.width < nb.width * 0.8
        const narrow = cb.width < (nb.width - 2 * Math.max(0, cb.x - nb.x)) * 0.6
        // Inferred columns stretch: a near-full-width image doesn't need a fixed width.
        if (c.component === 'Image' && !narrow) delete c.width
        if (centred && c.component !== 'Text' && c.component !== 'Link') c.layout = { ...(c.layout ?? {}), align: 'center' }
        else if (!centred && narrow && !['Text', 'Link', 'Spacer', 'Divider'].includes(c.component)) c.layout = { ...(c.layout ?? {}), align: 'start' }
        if (centred && (c.component === 'Text' || c.component === 'Link') && !c.align) c.align = 'center'
        out.push(c)
      }
    } else out.push(rowNode(r))
  })
  flushGrid()

  const contentLeft = Math.min(...items.map((c) => box(c).x), nb.x + nb.width)
  const contentRight = Math.max(...items.map((c) => box(c).x + box(c).width), nb.x)
  const contentTop = Math.min(...items.map((c) => box(c).y), nb.y + nb.height)
  const contentBottom = Math.max(...items.map((c) => box(c).y + box(c).height), nb.y)
  const phone = isRoot && nb.width < 600
  const left = Math.max(0, contentLeft - nb.x)
  const right = Math.max(0, nb.x + nb.width - contentRight)
  const top = Math.max(0, contentTop - nb.y - (phone ? 54 : 0))
  const bottom = Math.max(0, nb.y + nb.height - contentBottom - (phone ? 34 : 0))
  const pad = items.length ? paddingOf(ctx, Math.min(top, 48), right, Math.min(bottom, 48), left) : undefined

  return {
    id: nextId(ctx, n.name),
    component,
    ...(component !== 'List' ? { gap: gapToken } : {}),
    ...(component !== 'List' && pad ? { padding: pad } : {}),
    ...(surface && component !== 'List' ? { surface } : {}),
    children: out as unknown as string[],
  }
}

// ——— devices, theme, entry point ———

function matchDevice(w: number, h: number): { platform: TargetPlatform; deviceId: string; orientation: 'portrait' | 'landscape'; exact: boolean } {
  const exact = DEVICE_PRESETS.find((d) => d.width === w && d.height === h)
  if (exact) return { platform: targetPlatformOf(exact), deviceId: exact.id, orientation: 'portrait', exact: true }
  const land = DEVICE_PRESETS.find((d) => targetPlatformOf(d) === 'mobile' && d.height === w && d.width === h)
  if (land) return { platform: 'mobile', deviceId: land.id, orientation: 'landscape', exact: true }
  // Scrolling screens are taller than the device: match on width.
  const platform: TargetPlatform = w < 600 ? 'mobile' : 'web'
  const pool = DEVICE_PRESETS.filter((d) => targetPlatformOf(d) === platform)
  const byWidth = pool.find((d) => d.width === w)
  const nearest = byWidth ?? pool.reduce((a, d) => (Math.abs(d.width - w) < Math.abs(a.width - w) ? d : a))
  return { platform, deviceId: nearest.id, orientation: 'portrait', exact: nearest.width === w }
}

function detectTheme(src: Source): { theme: FigmaImport['theme']; fidelity: FigmaImport['fidelity']; fontIssue?: string } {
  const colors = new Map<string, number>()
  const fonts = new Map<string, number>()
  let saturated = 0
  let painted = 0
  const names: string[] = []
  for (const root of src.roots) {
    walk(root, (n) => {
      names.push(componentName(n, src).toLowerCase())
      const fill = solidFill(n)
      if (fill) {
        painted += 1
        if (isSaturated(fill)) {
          saturated += 1
          const hex = toHex(fill)
          const art = ['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'POLYGON', 'ELLIPSE'].includes(n.type)
          const weight = /button|btn|cta|primary|fab/i.test(componentName(n, src)) ? 10 : art ? 0.2 : n.type === 'TEXT' ? 0.5 : 1
          colors.set(hex, (colors.get(hex) ?? 0) + weight)
        }
      }
      if (n.type === 'TEXT' && n.style?.fontFamily) {
        fonts.set(n.style.fontFamily, (fonts.get(n.style.fontFamily) ?? 0) + (n.characters?.length ?? 1))
      }
    })
  }
  const top = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const family = top(fonts)
  const blob = names.join(' ')
  const designSystem: 'material' | 'apple' | undefined =
    /\bm3\b|material/.test(blob) || family === 'Roboto' ? 'material' : /\bios\b|sf ?pro|apple|cupertino/.test(blob) || /^SF /.test(family ?? '') ? 'apple' : undefined
  const theme: FigmaImport['theme'] = {}
  if (designSystem) theme.designSystem = designSystem
  const primary = top(colors)
  if (primary) theme.primaryColor = primary
  let fontIssue: string | undefined
  if (family) {
    const g = GOOGLE_FONTS.find((f) => f.family.toLowerCase() === family.toLowerCase())
    const isSystemDefault = (designSystem === 'material' && family === 'Roboto') || /^SF /.test(family)
    if (g && !isSystemDefault) theme.font = g.id
    else if (!g && !isSystemDefault) fontIssue = `Font "${family}" isn't in Layr's font list; the design system's font is used`
  }
  const fidelity = painted > 0 && saturated / painted < 0.02 ? 'wireframe' : 'hifi'
  return { theme, fidelity, fontIssue }
}

/** Top-level frames of a page (or the node itself when a frame was linked directly). */
function screensIn(root: FigmaNode): FigmaNode[] {
  const isScreen = (n: FigmaNode) => ['FRAME', 'COMPONENT', 'INSTANCE'].includes(n.type) && box(n).width >= 240 && box(n).height >= 240
  if (isScreen(root)) return [root]
  const out: FigmaNode[] = []
  for (const c of kids(root)) {
    if (c.type === 'SECTION' || c.type === 'GROUP') out.push(...screensIn(c))
    else if (isScreen(c)) out.push(c)
  }
  return out.sort((a, b) => box(a).y - box(b).y || box(a).x - box(b).x)
}

/** A frame holding only a heading, placed above a row of screens to name it ("Onboarding"). */
function isSectionLabel(f: FigmaNode): boolean {
  const b = box(f)
  const ratio = Math.max(b.width, b.height) / Math.max(1, Math.min(b.width, b.height))
  let text = 0
  let other = 0
  walk(f, (c) => {
    if (c === f || !visible(c)) return
    if (c.type === 'TEXT') text++
    else if (!['FRAME', 'GROUP'].includes(c.type)) other++
  })
  return ratio >= 2.5 && text >= 1 && text <= 3 && other === 0
}

export function convertFigma(src: Source): FigmaImport {
  const issues: ImportIssue[] = []
  const stats: FigmaImport['stats'] = { screens: 0, nodes: 0, components: 0, inferredLayouts: 0, imagePlaceholders: 0, links: 0 }
  const { theme, fidelity, fontIssue } = detectTheme(src)
  if (fontIssue) issues.push({ kind: 'font', severity: 'info', message: fontIssue })

  const usedScreenIds = new Set<string>()
  const frameToScreen = new Map<string, string>()
  const links: Ctx['links'] = []
  const pages: FigmaImport['pages'] = []
  const byFigma = new Map<string, TreeNode>()

  for (const root of src.roots) {
    const all = screensIn(root)
    const labels = all.filter(isSectionLabel)
    const frames = all.filter((f) => !labels.includes(f))
    if (!frames.length) continue
    const pageName = root.type === 'CANVAS' ? root.name : 'Figma'
    // Section labels above rows of screens split the page into Layr pages.
    const sorted = [...labels].sort((a, b) => box(a).y - box(b).y)
    const labelOf = (f: FigmaNode) => [...sorted].reverse().find((l) => box(l).y <= box(f).y + 10)
    const groups = new Map<FigmaNode | undefined, FigmaNode[]>()
    for (const f of frames) groups.set(labelOf(f), [...(groups.get(labelOf(f)) ?? []), f])
    for (const l of labels) {
      issues.push({ kind: 'skipped', severity: 'info', figmaId: l.id, figmaName: l.name, message: `Section label "${texts(l).map(textOf).join(' ')}" used as a page name, not a screen` })
    }
    const multi = src.roots.length > 1
    for (const [label, members] of groups) {
      const title = label ? texts(label).map(textOf).join(' ') || label.name : pageName
      const name = groups.size === 1 ? pageName : multi && label ? `${pageName} – ${title}` : title
      pages.push({ name, screens: convertScreens(members) })
    }
  }

  function convertScreens(frames: FigmaNode[]): ImportedScreen[] {
    const screens: ImportedScreen[] = []
    for (const f of frames) {
      let id = slug(f.name)
      for (let i = 2; usedScreenIds.has(id); i++) id = `${slug(f.name)}-${i}`
      usedScreenIds.add(id)
      frameToScreen.set(f.id, id)
      const b = box(f)
      const device = matchDevice(Math.round(b.width), Math.round(b.height))
      if (!device.exact) {
        issues.push({ kind: 'device', severity: 'info', screenId: id, figmaId: f.id, figmaName: f.name, message: `Frame ${Math.round(b.width)}×${Math.round(b.height)} has no exact device preset; using ${device.deviceId}` })
      }
      const ctx: Ctx = { src, issues, screenId: id, screenBox: b, used: new Set(), primary: theme.primaryColor, links, stats, roundedSpacing: 0, byFigma }
      const tree: TreeNode = collapseSegments(convert(f, ctx, null, true) ?? { id: `${id}/root`, component: 'Stack', children: [] })
      // The screen frame is the root Stack; keep its id predictable.
      ctx.used.delete(tree.id)
      tree.id = `${id}/root`
      if (tree.component !== 'Stack') {
        Object.assign(tree, { component: 'Stack' })
        delete (tree as Record<string, unknown>).columns
      }
      if (ctx.roundedSpacing > 0) {
        issues.push({ kind: 'spacing', severity: 'info', screenId: id, figmaId: f.id, figmaName: f.name, message: `${ctx.roundedSpacing} spacing values were rounded to the nearest token` })
      }
      screens.push({ id, name: f.name, figmaId: f.id, platform: device.platform, deviceId: device.deviceId, orientation: device.orientation, root: tree })
      stats.screens += 1
    }
    return screens
  }

  // Prototype links: Figma destinations → Layr screens.
  for (const l of links) {
    if (l.back) {
      l.node.action = { type: 'back' }
      stats.links += 1
    } else if (l.dest && frameToScreen.has(l.dest)) {
      l.node.action = { type: 'navigate', to: frameToScreen.get(l.dest)! }
      stats.links += 1
    } else {
      issues.push({ kind: 'link', severity: 'info', nodeId: l.node.id, figmaId: l.figma.id, figmaName: l.figma.name, message: `Prototype link from "${l.figma.name}" goes to something that isn't an imported screen (overlay or other page); dropped` })
    }
  }

  // Connector arrows drawn on the canvas (not prototype links): element → screen.
  const parentOf = new Map<string, FigmaNode>()
  for (const root of src.roots) walk(root, (c) => c.children?.forEach((k) => parentOf.set(k.id, c)))
  const nodeById = new Map<string, FigmaNode>()
  for (const root of src.roots) walk(root, (c) => nodeById.set(c.id, c))
  const screenOf = (id: string | undefined): string | undefined => {
    for (let n = id ? nodeById.get(id) : undefined; n; n = parentOf.get(n.id)) if (frameToScreen.has(n.id)) return frameToScreen.get(n.id)
    return undefined
  }
  for (const root of src.roots) {
    walk(root, (c) => {
      if (c.type !== 'CONNECTOR') return
      const from = c.connectorStart?.endpointNodeId
      const to = c.connectorEnd?.endpointNodeId
      const dest = to && frameToScreen.get(to) ? frameToScreen.get(to) : undefined
      if (!from || !dest || frameToScreen.has(from)) return // frame-to-frame arrows have no element to tap
      let tree: TreeNode | undefined
      for (let n = nodeById.get(from); n && !frameToScreen.has(n.id) && !tree; n = parentOf.get(n.id)) tree = byFigma.get(n.id)
      if (!tree || tree.action || screenOf(from) === dest) return
      tree.action = { type: 'navigate', to: dest }
      stats.links += 1
    })
  }

  return { name: src.name, pages, theme, fidelity, issues: collapse(issues), stats }
}

/** Repeated notes (e.g. every card in a list) become one line with a count. */
function collapse(issues: ImportIssue[]): ImportIssue[] {
  const groups = new Map<string, { first: ImportIssue; count: number }>()
  for (const i of issues) {
    const key = `${i.kind}|${i.screenId}|${i.message}`
    const g = groups.get(key)
    if (g) g.count += 1
    else groups.set(key, { first: i, count: 1 })
  }
  return [...groups.values()].map(({ first, count }) => (count > 1 ? { ...first, message: `${count}× ${first.message}` } : first))
}
