/**
 * Scene v2 screen content: a semantic layout tree (see docs/architecture-v2.md).
 *
 * The agent describes WHAT is on a screen (components, variants, structure).
 * Layr decides HOW it looks: positions come from CSS flex/grid, visuals from
 * the active design system. No coordinates or styles live in these nodes,
 * except px sizes on Image / Overlay placement / maxWidth.
 */
import type { TargetPlatform } from '../../projects/types.ts'
import { isTransitionIntent, type TransitionIntent } from '../../motion/types.ts'

/** Spacing scale (8pt rhythm). */
export const SPACE = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  '2xl': 48,
} as const
export type SpaceToken = keyof typeof SPACE

/** Uniform token, or [vertical, horizontal]. */
export type Padding = SpaceToken | [SpaceToken, SpaceToken]

export type Align = 'start' | 'center' | 'end' | 'stretch'
export type Justify = 'start' | 'center' | 'end' | 'between'

/** How a node sits inside its parent. */
export interface NodeLayout {
  /** Take remaining space along the parent stack's direction. */
  grow?: boolean
  /** Cross-axis alignment override. */
  align?: Align
  /** Columns spanned inside a Grid (clamped to the grid's columns). */
  span?: number
  /** Cap width in px (readable columns on web/desktop). Centered when set. */
  maxWidth?: number
  /** Overlay children only: px offsets from the overlay's edges. */
  position?: { top?: number; right?: number; bottom?: number; left?: number }
}

/**
 * Override keys: `<platform>` or `<platform>:<orientation>`, e.g. `web`,
 * `mobile:landscape`. Most specific wins. Values are partial node props.
 */
export type OverrideKey = TargetPlatform | `${TargetPlatform}:${'portrait' | 'landscape'}`

export const COMPONENTS = [
  // layout
  'Stack',
  'Grid',
  'Card',
  'List',
  'Divider',
  'Spacer',
  'Overlay',
  // content
  'Text',
  'Icon',
  'Image',
  'Avatar',
  'Badge',
  // inputs
  'Button',
  'IconButton',
  'TextField',
  'Checkbox',
  'Switch',
  'Radio',
  'Select',
  'Slider',
  'SegmentedControl',
  // navigation
  'TopBar',
  'TabBar',
  'Tabs',
  'Link',
  'ListItem',
  // feedback
  'ProgressBar',
  'ProgressRing',
  'Pagination',
  // more primitives
  'BottomSheet',
  'Dialog',
  'Snackbar',
  'Banner',
  'Chip',
  'FAB',
  'OtpInput',
  'Rating',
  'Skeleton',
  'MapPreview',
  'PhotoTile',
  'Stepper',
  // project components (see components.ts)
  'Instance',
  'Slot',
] as const
export type ComponentName = (typeof COMPONENTS)[number]

/** Components that may have `children`. */
export const CONTAINERS: ReadonlySet<ComponentName> = new Set([
  'Stack',
  'Grid',
  'Card',
  'List',
  'Overlay',
  'Instance',
  'BottomSheet',
  'Dialog',
])

/** Containers drawn above the screen with a scrim (a sheet or dialog open over it). */
export const MODALS: ReadonlySet<ComponentName> = new Set(['BottomSheet', 'Dialog'])

export type TextRole = 'display' | 'title' | 'headline' | 'body' | 'label' | 'caption'
/** Built-in tones, or a custom role from the project's tokens.json (`color.custom`, custom design system). */
export type Tone = 'default' | 'muted' | 'primary' | 'danger' | 'success' | 'warning' | (string & {})
export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger'
export type Surface = 'default' | 'muted' | 'primary'

/**
 * What happens when the user taps a node (prototype flows). `navigate` opens
 * another screen (drawn as an arrow on the canvas); `back` returns to the
 * previous one. Not per-layout: an action is the same on every platform.
 *
 * `transition` is the intent of a navigate (`push`, `modal`, `sheet`, …); each platform plays
 * its native version (src/motion). Unset: a sheet or dialog on the target opens as such, phones
 * push, the web crossfades. A back reverses however its screen arrived.
 */
export type NodeAction = { type: 'navigate'; to: string; transition?: TransitionIntent } | { type: 'back' }

export function isNodeAction(v: unknown): v is NodeAction {
  if (!v || typeof v !== 'object') return false
  const a = v as Record<string, unknown>
  if (a.type === 'back') return true
  if (a.type !== 'navigate' || typeof a.to !== 'string' || a.to === '') return false
  return a.transition === undefined || isTransitionIntent(a.transition)
}

/**
 * One node. Props are flat on the node (A2UI style); unknown props are kept
 * but ignored by renderers. See `CATALOG` for each component's props.
 */
export interface TreeNode {
  id: string
  component: ComponentName
  children?: string[]
  layout?: NodeLayout
  action?: NodeAction
  /** Not rendered (handy in overrides, variant patches and screen states). */
  hidden?: boolean
  /** Child of an Instance: which slot of the component it fills (default 'content'). */
  slot?: string
  /** Emphasis from design tokens only (no raw colours): see `NodeStyle`. */
  style?: NodeStyle
  overrides?: Partial<Record<OverrideKey, Partial<Omit<TreeNode, 'id' | 'component' | 'children' | 'action' | 'overrides'>>>>
  [prop: string]: unknown
}

export type NodeMap = Record<string, TreeNode>

/** Human/agent-readable catalog: props per component (served to agents). */
export const CATALOG: Record<ComponentName, { group: string; props: string; container?: boolean }> = {
  Stack: { group: 'layout', container: true, props: "direction: 'column'|'row' (column), gap: Space, padding: Space|[v,h], align: Align (column→stretch), justify: 'start'|'center'|'end'|'between', wrap, scroll, surface: 'default'|'muted'|'primary'" },
  Grid: { group: 'layout', container: true, props: 'columns: items per row (default: device grid, mobile 4 / tablet 8 / web 12), gap: Space. Equal-width items: set columns (override it per layout, e.g. mobile:landscape 6) and leave span off. layout.span only for uneven items (a feature card 2 wide)' },
  Card: { group: 'layout', container: true, props: "gap: Space (sm), padding: Space (md), direction, surface" },
  List: { group: 'layout', container: true, props: 'dividers: boolean (true); children usually ListItem' },
  Divider: { group: 'layout', props: '' },
  Spacer: { group: 'layout', props: 'size: Space; or layout.grow to push siblings apart' },
  Overlay: { group: 'layout', container: true, props: 'children flow as a column; children with layout.position {top,right,bottom,left} px float on top (FABs, badges, hero art)' },
  Text: { group: 'content', props: "text, role: 'display'|'title'|'headline'|'body'|'label'|'caption' (body), tone: Tone, align: 'start'|'center'|'end', maxLines" },
  Icon: { group: 'content', props: "name (glyph id from ICON_NAMES), size: 'sm'|'md'|'lg' (md), tone" },
  Image: { group: 'content', props: "alt (caption for placeholder), src?, aspect: '1:1'|'4:3'|'16:9'|'3:4' or height px, shape: 'rounded'|'circle'|'square'" },
  Avatar: { group: 'content', props: "name (initials), src?, size: 'sm'|'md'|'lg'" },
  Badge: { group: 'content', props: 'text, tone' },
  Button: { group: 'inputs', props: "state?: 'default'|'disabled'|'focused'|'pressed'|'error' (any input; preview a component state), label, variant: 'primary'|'secondary'|'tertiary'|'danger' (primary), size: 'sm'|'md'|'lg', icon?, iconPosition: 'start'|'end', disabled" },
  IconButton: { group: 'inputs', props: "icon, label (a11y), variant: 'primary'|'secondary'|'tertiary' (tertiary)" },
  TextField: { group: 'inputs', props: "label?, placeholder?, value?, kind: 'text'|'email'|'password'|'search'|'multiline', helper?, error?, leadingIcon?, trailingIcon? (password → eye)" },
  Checkbox: { group: 'inputs', props: 'label, checked' },
  Switch: { group: 'inputs', props: 'label, checked' },
  Radio: { group: 'inputs', props: 'label, checked' },
  Select: { group: 'inputs', props: 'label?, value?, placeholder?' },
  Slider: { group: 'inputs', props: 'value: 0–100, label?' },
  SegmentedControl: { group: 'inputs', props: 'options: string[], selected: index' },
  TopBar: { group: 'navigation', props: 'title?, leading?: icon name, trailing?: icon name[], large?: boolean' },
  TabBar: { group: 'navigation', props: 'items: {icon, label}[], selected: index (screen bottom nav)' },
  Tabs: { group: 'navigation', props: 'items: string[], selected: index' },
  Link: { group: 'navigation', props: "text, align: 'start'|'center'|'end'" },
  ListItem: { group: 'navigation', props: "title, subtitle?, leading?: icon name, trailing?: 'chevron'|'checkbox'|'switch'|string, checked?" },
  ProgressBar: { group: 'feedback', props: 'value: 0–1, label?' },
  ProgressRing: { group: 'feedback', props: "value: 0–1, label?, size: 'sm'|'md'|'lg'" },
  Pagination: { group: 'feedback', props: 'steps, current (1-based)' },
  BottomSheet: { group: 'overlays', container: true, props: "title?, handle (true), scrim (theme scrim; 'strong', 'blur', false or { color?: role, opacity?: 0–1, blur?: px }), gap, padding (lg). Opens over the whole frame from the bottom edge (it pads itself clear of the home indicator); put it last in the root" },
  Dialog: { group: 'overlays', container: true, props: "title?, text?, scrim (theme scrim; 'strong', 'blur', false or { color?: role, opacity?: 0–1, blur?: px }), gap, padding (lg). Centered over the whole frame; children are its body and actions (a row Stack of Buttons)" },
  Snackbar: { group: 'feedback', props: 'text, actionLabel?, tone. In flow: pin it near the bottom with a grow Spacer above, or float it in an Overlay' },
  Banner: { group: 'feedback', props: "text, title?, tone ('primary' info, 'success', 'warning', 'danger' or a custom role), icon?, actionLabel?, dismissible" },
  Chip: { group: 'inputs', props: "label, kind: 'assist'|'filter'|'status' (assist), selected (filter), icon?, tone (status)" },
  FAB: { group: 'inputs', props: "icon (plus), label? (extended FAB), size: 'sm'|'md'|'lg', variant: 'primary'|'surface'. Float it in an Overlay with layout.position" },
  OtpInput: { group: 'inputs', props: 'length (6, 4–8), value?, label?, error?' },
  Rating: { group: 'inputs', props: "value, max (5), kind: 'stars'|'scale' (scale = numbered 1..max), label?, size" },
  Skeleton: { group: 'feedback', props: "kind: 'text'|'title'|'avatar'|'image'|'button'|'listItem'|'card' (text), lines (text: 3). Loading placeholder" },
  MapPreview: { group: 'content', props: 'height px (160), pins (1), route (false), label?' },
  PhotoTile: { group: 'inputs', props: "kind: 'add'|'photo' (add), src?, label?, aspect ('1:1'), removable. Grid of photos + one add tile" },
  Stepper: { group: 'navigation', props: 'steps: string[], current: index. Progress header for multi-step flows' },
  Instance: { group: 'project', container: true, props: "of: project component name, props: { <prop>: value }, variant: { <axis>: option }. Children fill the component's slots (child `slot`: slot name, default 'content'). See projectComponents in the catalog" },
  Slot: { group: 'project', props: "name (default 'content'). Only inside a project component's tree: where an instance's children go" },
}

/**
 * Machine-readable prop types, per component. Served by `/api/v1/catalog` and
 * checked by lint. An array is an enum. `unit` is 0–1, `percent` 0–100,
 * `index` a 0-based integer, `icon` a glyph name from `ICON_NAMES`.
 */
export type PropType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'space'
  | 'padding'
  | 'icon'
  | 'icons'
  | 'strings'
  | 'tabItems'
  | 'unit'
  | 'percent'
  | 'index'
  | 'aspect'
  | 'tone'
  | 'record'
  | 'scrim'
  | readonly string[]

const ALIGNS = ['start', 'center', 'end', 'stretch'] as const
const TEXT_ALIGN = ['start', 'center', 'end'] as const
export const TONES = ['default', 'muted', 'primary', 'danger', 'success', 'warning'] as const
const SIZES = ['sm', 'md', 'lg'] as const
const SURFACES = ['default', 'muted', 'primary'] as const
/** Interaction states a component can be previewed in (`state` prop). */
export const INTERACTION_STATES = ['default', 'disabled', 'focused', 'pressed', 'error'] as const
/** Components drawn with their own focused / error look (a field border), not a generic ring. */
export const FIELD_LIKE: ReadonlySet<string> = new Set(['TextField', 'Select', 'OtpInput'])

export const PROPS: Record<ComponentName, Record<string, PropType>> = {
  Stack: {
    direction: ['column', 'row'],
    gap: 'space',
    padding: 'padding',
    align: ALIGNS,
    justify: ['start', 'center', 'end', 'between'],
    wrap: 'boolean',
    scroll: 'boolean',
    surface: SURFACES,
  },
  Grid: { columns: 'number', gap: 'space', padding: 'padding' },
  Card: { direction: ['column', 'row'], gap: 'space', padding: 'padding', surface: SURFACES },
  List: { dividers: 'boolean' },
  Divider: {},
  Spacer: { size: 'space' },
  Overlay: {},
  Text: { text: 'string', role: ['display', 'title', 'headline', 'body', 'label', 'caption'], tone: 'tone', align: TEXT_ALIGN, maxLines: 'number' },
  Icon: { name: 'icon', size: SIZES, tone: 'tone' },
  Image: { alt: 'string', src: 'string', aspect: 'aspect', height: 'number', width: 'number', shape: ['rounded', 'circle', 'square'] },
  Avatar: { name: 'string', src: 'string', size: SIZES },
  Badge: { text: 'string', tone: 'tone' },
  Button: { label: 'string', variant: ['primary', 'secondary', 'tertiary', 'danger'], size: SIZES, icon: 'icon', iconPosition: ['start', 'end'], disabled: 'boolean', state: INTERACTION_STATES },
  IconButton: { icon: 'icon', label: 'string', variant: ['primary', 'secondary', 'tertiary'], state: INTERACTION_STATES },
  TextField: { label: 'string', placeholder: 'string', value: 'string', kind: ['text', 'email', 'password', 'search', 'multiline'], helper: 'string', error: 'string', leadingIcon: 'icon', trailingIcon: 'icon', state: INTERACTION_STATES },
  Checkbox: { label: 'string', checked: 'boolean', state: INTERACTION_STATES },
  Switch: { label: 'string', checked: 'boolean', state: INTERACTION_STATES },
  Radio: { label: 'string', checked: 'boolean', state: INTERACTION_STATES },
  Select: { label: 'string', value: 'string', placeholder: 'string', state: INTERACTION_STATES },
  Slider: { value: 'percent', label: 'string', state: INTERACTION_STATES },
  SegmentedControl: { options: 'strings', selected: 'index', state: INTERACTION_STATES },
  TopBar: { title: 'string', leading: 'icon', trailing: 'icons', large: 'boolean' },
  TabBar: { items: 'tabItems', selected: 'index' },
  Tabs: { items: 'strings', selected: 'index' },
  Link: { text: 'string', align: TEXT_ALIGN, state: INTERACTION_STATES },
  ListItem: { title: 'string', subtitle: 'string', leading: 'icon', trailing: 'string', checked: 'boolean', state: INTERACTION_STATES },
  ProgressBar: { value: 'unit', label: 'string' },
  ProgressRing: { value: 'unit', label: 'string', size: SIZES },
  Pagination: { steps: 'number', current: 'number' },
  BottomSheet: { title: 'string', handle: 'boolean', scrim: 'scrim', gap: 'space', padding: 'padding' },
  Dialog: { title: 'string', text: 'string', scrim: 'scrim', gap: 'space', padding: 'padding' },
  Snackbar: { text: 'string', actionLabel: 'string', tone: 'tone' },
  Banner: { text: 'string', title: 'string', tone: 'tone', icon: 'icon', actionLabel: 'string', dismissible: 'boolean' },
  Chip: { label: 'string', kind: ['assist', 'filter', 'status'], selected: 'boolean', icon: 'icon', tone: 'tone', state: INTERACTION_STATES },
  FAB: { icon: 'icon', label: 'string', size: SIZES, variant: ['primary', 'surface'], state: INTERACTION_STATES },
  OtpInput: { length: 'number', value: 'string', label: 'string', error: 'string', state: INTERACTION_STATES },
  Rating: { value: 'number', max: 'number', kind: ['stars', 'scale'], label: 'string', size: SIZES },
  Skeleton: { kind: ['text', 'title', 'avatar', 'image', 'button', 'listItem', 'card'], lines: 'number' },
  MapPreview: { height: 'number', pins: 'number', route: 'boolean', label: 'string' },
  PhotoTile: { kind: ['add', 'photo'], src: 'string', label: 'string', aspect: 'aspect', removable: 'boolean' },
  Stepper: { steps: 'strings', current: 'index' },
  Instance: { of: 'string', props: 'record', variant: 'record' },
  Slot: { name: 'string' },
}

/** Keys every node may carry besides its component props. */
export const NODE_KEYS = ['id', 'component', 'children', 'layout', 'action', 'overrides', 'hidden', 'slot', 'style'] as const

/** Corner radius tokens for `style.radius`: the design system's own radii, plus none / full. */
export const STYLE_RADII = ['none', 'chip', 'button', 'field', 'card', 'sheet', 'full'] as const
export const STYLE_KEYS = ['background', 'border', 'text', 'radius', 'elevation'] as const

/**
 * Limited style override on any node, from tokens only: colour roles of the design system
 * (`primaryContainer`, `surfaceContainerHigh`, `error`, … or a custom role from tokens.json),
 * a radius token and an elevation level. `text` defaults to the background's on- colour.
 */
export interface NodeStyle {
  background?: string
  border?: string
  text?: string
  radius?: (typeof STYLE_RADII)[number]
  elevation?: 0 | 1 | 2 | 3
}

export function isComponent(name: unknown): name is ComponentName {
  return typeof name === 'string' && (COMPONENTS as readonly string[]).includes(name)
}
