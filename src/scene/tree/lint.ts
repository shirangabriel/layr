/**
 * Design lint for layout-tree screens. Pure: runs on the server
 * (`GET /api/v1/lint`, mutate responses) and in tests.
 *
 * Each screen is checked once per variant it renders in (mobile portrait,
 * mobile landscape, web, desktop), after applying that variant's overrides.
 * An issue found in every variant has no `where`; otherwise `where` lists them.
 */
import type { TargetPlatform } from '../../projects/types.ts'
import { ICON_NAMES } from '../../icons/glyphs.ts'
import type { Journey, MobileScreen, Scene } from '../types.ts'
import { resolveNode } from './ops.ts'
import { COLOR_KEYS } from '../../design-system/custom-tokens.ts'
import { applyScreenState } from './states.ts'
import { scrimError } from './scrim.ts'
import { lintA11y } from './a11y.ts'
import type { DesignTokens } from '../../design-system/types.ts'
import { DEFAULT_SLOT, expandInstances, slotsOf, type ComponentDef } from './components.ts'
import {
  CONTAINERS,
  MODALS,
  NODE_KEYS,
  STYLE_KEYS,
  STYLE_RADII,
  PROPS,
  TONES,
  SPACE,
  isComponent,
  type NodeMap,
  type PropType,
  type TreeNode,
} from './types.ts'

export type LintSeverity = 'error' | 'warning' | 'info'

export interface LintIssue {
  screenId: string
  nodeId?: string
  rule: string
  severity: LintSeverity
  message: string
  /** Variants the issue appears in (`mobile:landscape`, `web`, …); absent = all. */
  where?: string[]
}

/** What lint knows besides the scene: the active project's design system and files. */
export interface LintContext {
  /** Custom roles valid as `tone` (tokens.json `color.custom` when the theme is custom). */
  customTones?: string[]
  /** Project components (taken from the scene by lintScene). */
  components?: ComponentDef[]
  /** The active design system's tokens: enables the accessibility rules (contrast, touch targets, text size). */
  tokens?: DesignTokens
  /** File names in the project's assets folder (`asset:<name>` refs); undefined = don't check. */
  assets?: string[]
}

export interface LintReport {
  issues: LintIssue[]
  summary: { screens: number; errors: number; warnings: number; info: number }
}

export const LINT_RULES: Record<string, { severity: LintSeverity; description: string }> = {
  'unknown-prop': { severity: 'warning', description: 'Prop not in the catalog for this component (ignored by renderers).' },
  'prop-type': { severity: 'error', description: 'Prop value has the wrong type or is not one of the allowed values.' },
  'bad-override': { severity: 'error', description: 'Override key is not a platform or platform:orientation, or overrides id/component/children.' },
  'unknown-tone': { severity: 'warning', description: "Tone is neither built in nor a custom role in the project's tokens.json (color.custom)." },
  'unknown-icon': { severity: 'error', description: 'Icon name is not in ICON_NAMES.' },
  'layout-misuse': { severity: 'warning', description: 'layout.span outside a Grid, layout.position outside an Overlay, or an unknown layout key.' },
  'missing-label': { severity: 'warning', description: 'Button, IconButton or Text with no text (IconButton labels are its accessible name).' },
  'empty-container': { severity: 'warning', description: 'Container with no children.' },
  'multiple-primary': { severity: 'warning', description: 'More than one primary Button visible: keep one clear primary action.' },
  'bar-placement': { severity: 'warning', description: 'TopBar should be the first child of the root, TabBar the last; one of each.' },
  'edge-inset': { severity: 'warning', description: 'Content closer than 16px to the screen edge.' },
  'uniform-span': { severity: 'warning', description: 'Every Grid child has the same span: set Grid.columns instead, so one override changes items per row.' },
  'wide-form': { severity: 'warning', description: 'Form fields spanning the full web/desktop width; cap the column with layout.maxWidth.' },
  'broken-link': { severity: 'error', description: 'A node action navigates to a screen that does not exist.' },
  'self-link': { severity: 'warning', description: 'A node action navigates to its own screen.' },
  'journey-gap': { severity: 'warning', description: 'Consecutive journey steps with no navigate action (or back) connecting them.' },
  'unknown-instance': { severity: 'error', description: 'Instance of a project component that does not exist.' },
  'instance-prop': { severity: 'error', description: "Instance prop or variant the component doesn't declare, or a value of the wrong type." },
  'slot-misuse': { severity: 'warning', description: "Slot outside a component, or an Instance child filling a slot the component doesn't have." },
  'bad-style': { severity: 'error', description: 'style uses an unknown key, a raw colour or an unknown colour role / radius / elevation (tokens only).' },
  contrast: { severity: 'error', description: 'Text below WCAG AA contrast (4.5:1, large text 3:1) or an icon below 3:1, with the project\'s design tokens.' },
  'touch-target': { severity: 'warning', description: 'Tap target below the platform minimum on a mobile layout: Apple 44pt drawn; Material 48dp (controls drawn under 32px can\'t be padded to it).' },
  'small-text': { severity: 'warning', description: 'A text role is smaller than 14px (body) or 11px (anything) in the design system.' },
  'missing-alt': { severity: 'warning', description: 'Image or photo tile without alt text / label.' },
  'missing-asset': { severity: 'error', description: 'An asset:<name> reference to a file that is not in the project\'s assets.' },
  'legacy-screen': { severity: 'info', description: 'Screen uses legacy absolute elements instead of a layout tree.' },
}

const ICONS = new Set<string>(ICON_NAMES)
/** Project asset reference prefix (`asset:logo.svg`); see agent-protocol/assets.ts. */
const ASSET = 'asset:'
const LAYOUT_KEYS = new Set(['grow', 'align', 'span', 'maxWidth', 'position'])
const MIN_INSET = 16
/** Nodes that are meant to run edge to edge (they inset their own content). */
const FULL_BLEED = new Set(['TopBar', 'TabBar', 'Tabs', 'Divider', 'Image', 'List', 'ListItem', 'Spacer', 'Overlay', 'BottomSheet', 'Dialog', 'MapPreview', 'Stepper'])
const FORM_FIELDS = new Set(['TextField', 'Select'])

type Variant = { platform: TargetPlatform; orientation: 'portrait' | 'landscape'; key: string }

function variantsFor(platforms: TargetPlatform[]): Variant[] {
  return platforms.flatMap((platform): Variant[] =>
    platform === 'mobile'
      ? [
          { platform, orientation: 'portrait', key: 'mobile' },
          { platform, orientation: 'landscape', key: 'mobile:landscape' },
        ]
      : [{ platform, orientation: 'portrait', key: platform }],
  )
}

const OVERRIDE_KEY = /^(mobile|web|desktop)(:(portrait|landscape))?$/

function nearestSpace(n: number): string {
  let best = 'none'
  for (const [k, v] of Object.entries(SPACE)) if (Math.abs(v - n) < Math.abs(SPACE[best as keyof typeof SPACE] - n)) best = k
  return best
}

function typeError(type: PropType, value: unknown): string | null {
  const isStr = typeof value === 'string'
  if (Array.isArray(type)) {
    return isStr && type.includes(value) ? null : `must be one of ${type.map((t) => `'${t}'`).join(', ')}`
  }
  switch (type) {
    case 'string':
      return isStr || typeof value === 'number' ? null : 'must be a string'
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? null : 'must be a number'
    case 'boolean':
      return typeof value === 'boolean' ? null : 'must be true or false'
    case 'space':
      if (isStr && value in SPACE) return null
      return typeof value === 'number'
        ? `must be a spacing token, not px (nearest: '${nearestSpace(value)}')`
        : `must be a spacing token: ${Object.keys(SPACE).join(', ')}`
    case 'padding':
      if (Array.isArray(value)) {
        return value.length === 2 && value.every((v) => typeof v === 'string' && v in SPACE)
          ? null
          : 'must be a spacing token or [vertical, horizontal] tokens'
      }
      return typeError('space', value)
    case 'icon':
      return isStr ? null : 'must be an icon name'
    case 'tone':
      return isStr ? null : `must be ${TONES.map((t) => `'${t}'`).join(', ')} or a custom role`
    case 'icons':
      return isStr || (Array.isArray(value) && value.every((v) => typeof v === 'string')) ? null : 'must be an icon name or a list of them'
    case 'strings':
      return Array.isArray(value) && value.every((v) => typeof v === 'string') ? null : 'must be a list of strings'
    case 'tabItems':
      return Array.isArray(value) && value.every((v) => v && typeof v === 'object' && typeof (v as { label?: unknown }).label === 'string')
        ? null
        : 'must be a list of { icon, label }'
    case 'unit':
      return typeof value === 'number' && value >= 0 && value <= 1 ? null : 'must be a number from 0 to 1'
    case 'percent':
      return typeof value === 'number' && value >= 0 && value <= 100 ? null : 'must be a number from 0 to 100'
    case 'index':
      return Number.isInteger(value) && (value as number) >= 0 ? null : 'must be a 0-based index'
    case 'aspect':
      return isStr && /^\d+:\d+$/.test(value) ? null : "must be a ratio like '16:9'"
    case 'scrim':
      return scrimError(value)
    default:
      return null
  }
}

/** Icon names a resolved node references, with the prop they come from. */
function iconRefs(n: TreeNode): [string, unknown][] {
  const out: [string, unknown][] = []
  const spec = PROPS[n.component]
  for (const [prop, type] of Object.entries(spec)) {
    const v = n[prop]
    if (v == null) continue
    if (type === 'icon') out.push([prop, v])
    if (type === 'icons') for (const x of Array.isArray(v) ? v : [v]) out.push([prop, x])
    if (type === 'tabItems' && Array.isArray(v)) for (const item of v) if (item?.icon) out.push([`${prop}.icon`, item.icon])
  }
  return out
}

/** Horizontal padding a container gives its children, in px. */
function insetOf(n: TreeNode): number {
  const pad = n.padding ?? (n.component === 'Card' ? 'md' : undefined)
  if (Array.isArray(pad)) return SPACE[pad[1] as keyof typeof SPACE] ?? 0
  return typeof pad === 'string' ? (SPACE[pad as keyof typeof SPACE] ?? 0) : 0
}

/** Checks that don't depend on the variant (raw node props and override keys). */
function lintStatic(screenId: string, nodes: NodeMap, screenIds: Set<string> | undefined, ctx: LintContext): LintIssue[] {
  const out: LintIssue[] = []
  for (const node of Object.values(nodes)) {
    if (!isComponent(node.component)) continue
    out.push(...lintInstance(screenId, node, nodes, ctx.components ?? []))
    for (const [where, layer] of [['', node], ...Object.entries(node.overrides ?? {}).map(([k, l]) => [`Override "${k}": `, l])] as [string, Record<string, unknown>][]) {
      for (const msg of styleErrors(layer?.style, ctx.customTones ?? [])) {
        out.push({ screenId, nodeId: node.id, rule: 'bad-style', severity: 'error', message: `${where}${msg}` })
      }
    }
    const a = node.action
    if (a?.type === 'navigate') {
      if (a.to === screenId) {
        out.push({ screenId, nodeId: node.id, rule: 'self-link', severity: 'warning', message: `${node.component} navigates to its own screen` })
      } else if (screenIds && !screenIds.has(a.to)) {
        out.push({ screenId, nodeId: node.id, rule: 'broken-link', severity: 'error', message: `${node.component} navigates to "${a.to}", which doesn't exist` })
      }
    }
    const spec = PROPS[node.component]
    const known = (k: string) => k in spec || (NODE_KEYS as readonly string[]).includes(k)
    for (const key of Object.keys(node)) {
      if (!known(key)) {
        out.push({ screenId, nodeId: node.id, rule: 'unknown-prop', severity: 'warning', message: `${node.component} has no prop "${key}"` })
      }
    }
    for (const [key, layer] of Object.entries(node.overrides ?? {})) {
      if (!OVERRIDE_KEY.test(key)) {
        out.push({ screenId, nodeId: node.id, rule: 'bad-override', severity: 'error', message: `Override key "${key}" must be a platform or platform:orientation (e.g. "web", "mobile:landscape")` })
        continue
      }
      for (const k of Object.keys(layer ?? {})) {
        if (k === 'id' || k === 'component' || k === 'children' || k === 'action') {
          out.push({ screenId, nodeId: node.id, rule: 'bad-override', severity: 'error', message: `Override "${key}" can't change ${k}` })
        } else if (!known(k)) {
          out.push({ screenId, nodeId: node.id, rule: 'unknown-prop', severity: 'warning', message: `Override "${key}": ${node.component} has no prop "${k}"` })
        }
      }
    }
  }
  return out
}

const COLOR_ROLES = new Set<string>(COLOR_KEYS)

/** Problems with a node's `style` (tokens only). */
export function styleErrors(style: unknown, customTones: string[]): string[] {
  if (style === undefined) return []
  if (!style || typeof style !== 'object' || Array.isArray(style)) return ['style must be an object { background?, border?, text?, radius?, elevation? }']
  const out: string[] = []
  const roles = `a colour role (${['primary', 'primaryContainer', 'secondaryContainer', 'surfaceContainerHigh', 'error', '…'].join(', ')}${customTones.length ? `, or custom: ${customTones.join(', ')}` : ''})`
  for (const [k, v] of Object.entries(style)) {
    if (!(STYLE_KEYS as readonly string[]).includes(k)) out.push(`style has no key "${k}" (${STYLE_KEYS.join(', ')})`)
    else if (k === 'radius') {
      if (!(STYLE_RADII as readonly string[]).includes(String(v))) out.push(`style.radius must be one of ${STYLE_RADII.map((r) => `'${r}'`).join(', ')} (got ${JSON.stringify(v)})`)
    } else if (k === 'elevation') {
      if (![0, 1, 2, 3].includes(v as number)) out.push(`style.elevation must be 0, 1, 2 or 3 (got ${JSON.stringify(v)})`)
    } else if (typeof v !== 'string') out.push(`style.${k} must be ${roles}`)
    else if (/^(#|rgb|hsl|color-mix)/i.test(v)) out.push(`style.${k} "${v}" is a raw colour; use ${roles}`)
    else if (!COLOR_ROLES.has(v) && !customTones.includes(v)) out.push(`style.${k} "${v}" is not ${roles}`)
  }
  return out
}

/** Instance / Slot checks against the project's components. */
function lintInstance(screenId: string, node: TreeNode, nodes: NodeMap, components: ComponentDef[]): LintIssue[] {
  const out: LintIssue[] = []
  const add = (rule: string, message: string) => out.push({ screenId, nodeId: node.id, rule, severity: LINT_RULES[rule]!.severity, message })
  if (node.component === 'Slot') add('slot-misuse', "Slot only belongs in a project component's tree")
  if (node.component !== 'Instance') return out
  const def = components.find((c) => c.name === node.of)
  if (!def) {
    const names = components.map((c) => c.name)
    add('unknown-instance', `Instance of "${String(node.of)}", which isn't a project component${names.length ? ` (have: ${names.join(', ')})` : ' (define it with defineComponent)'}`)
    return out
  }
  const layers = [node, ...Object.values(node.overrides ?? {})] as Record<string, unknown>[]
  for (const layer of layers) {
    for (const [k, v] of Object.entries((layer.props ?? {}) as Record<string, unknown>)) {
      const spec = def.props?.[k]
      if (!spec) add('instance-prop', `${def.name} has no prop "${k}" (props: ${Object.keys(def.props ?? {}).join(', ') || 'none'})`)
      else {
        const err = v == null ? null : typeError(spec.type, v)
        if (err) add('instance-prop', `${def.name}.props.${k} ${err} (got ${JSON.stringify(v)})`)
      }
    }
    for (const [axis, opt] of Object.entries((layer.variant ?? {}) as Record<string, unknown>)) {
      const a = def.variants?.[axis]
      if (!a) add('instance-prop', `${def.name} has no variant "${axis}" (variants: ${Object.keys(def.variants ?? {}).join(', ') || 'none'})`)
      else if (typeof opt !== 'string' || !a.options.includes(opt)) add('instance-prop', `${def.name}.variant.${axis} must be one of ${a.options.map((o) => `'${o}'`).join(', ')} (got ${JSON.stringify(opt)})`)
    }
  }
  const slots = slotsOf(def)
  for (const c of node.children ?? []) {
    const slot = nodes[c]?.slot ?? DEFAULT_SLOT
    if (!slots.includes(String(slot))) {
      add('slot-misuse', slots.length ? `${c} fills slot "${String(slot)}", but ${def.name} has slots: ${slots.join(', ')}` : `${def.name} has no slots, so child ${c} isn't shown`)
    }
  }
  return out
}

/** Checks on the tree as rendered in one variant (instances expanded into their components). */
function lintVariant(screenId: string, root: string, screenNodes: NodeMap, v: Variant, ctx: LintContext): LintIssue[] {
  const out: LintIssue[] = []
  const { nodes, owner, origin } = expandInstances(root, screenNodes, ctx.components, v.platform, v.orientation)
  // Issues inside an instance land on the instance node, naming the component's node.
  const add = (nodeId: string | undefined, rule: string, message: string) =>
    out.push({
      screenId,
      nodeId: nodeId && owner[nodeId] ? owner[nodeId] : nodeId,
      rule,
      severity: LINT_RULES[rule]!.severity,
      message: nodeId && origin[nodeId] ? `${origin[nodeId]}: ${message}` : message,
    })
  const knownTones = new Set<string>([...TONES, ...(ctx.customTones ?? [])])
  const toneHint = ctx.customTones?.length ? `custom roles: ${ctx.customTones.join(', ')}` : 'custom roles need the custom design system with color.custom in tokens.json'
  const resolved = (id: string) => resolveNode(nodes[id]!, v.platform, v.orientation)
  const wide = v.platform !== 'mobile'
  const primaries: string[] = []
  let wideFields: string[] = []

  const walk = (id: string, parent: TreeNode | null, inset: number, capped: boolean) => {
    const n = resolved(id)
    if (!isComponent(n.component) || n.hidden) return
    const spec = PROPS[n.component]

    for (const [prop, type] of Object.entries(spec)) {
      const value = n[prop]
      if (value == null) continue
      const err = typeError(type, value)
      if (err) add(id, 'prop-type', `${n.component}.${prop} ${err} (got ${JSON.stringify(value)})`)
      else if (type === 'tone' && typeof value === 'string' && !knownTones.has(value)) {
        add(id, 'unknown-tone', `${n.component}.tone "${value}" is not a known tone (${TONES.join(', ')}; ${toneHint})`)
      } else if (type === 'scrim' && value && typeof value === 'object') {
        // The scrim colour is a role, like style colours: no raw values.
        const c = (value as { color?: unknown }).color
        const custom = ctx.customTones ?? []
        const roles = `a colour role (scrim, onSurface, primary, …${custom.length ? `, or custom: ${custom.join(', ')}` : ''})`
        if (typeof c === 'string' && c !== 'scrim') {
          if (/^(#|rgb|hsl|color-mix)/i.test(c)) add(id, 'bad-style', `${n.component}.scrim.color "${c}" is a raw colour; use ${roles}`)
          else if (!COLOR_ROLES.has(c) && !custom.includes(c)) add(id, 'bad-style', `${n.component}.scrim.color "${c}" is not ${roles}`)
        }
      }
    }
    const assetMissing = (ref: string) => ctx.assets !== undefined && !ctx.assets.includes(ref.slice(ASSET.length))
    for (const [prop, name] of iconRefs(n)) {
      if (typeof name !== 'string') continue
      if (name.startsWith(ASSET)) {
        if (!/\.svg$/i.test(name)) add(id, 'unknown-icon', `${n.component}.${prop}: "${name}" must be an SVG asset to use as an icon (use Image for photos)`)
        else if (assetMissing(name)) add(id, 'missing-asset', `${n.component}.${prop}: "${name}" isn't in the project's assets (${ctx.assets!.length ? ctx.assets!.join(', ') : 'none uploaded'})`)
      } else if (!ICONS.has(name)) add(id, 'unknown-icon', `${n.component}.${prop}: unknown icon "${name}"`)
    }
    if (typeof n.src === 'string' && n.src.startsWith(ASSET) && assetMissing(n.src)) {
      add(id, 'missing-asset', `${n.component}.src: "${n.src}" isn't in the project's assets (${ctx.assets!.length ? ctx.assets!.join(', ') : 'none uploaded'})`)
    }

    const layout = n.layout ?? {}
    for (const k of Object.keys(layout)) if (!LAYOUT_KEYS.has(k)) add(id, 'layout-misuse', `Unknown layout key "${k}"`)
    if (layout.span != null && parent?.component !== 'Grid') add(id, 'layout-misuse', 'layout.span only applies inside a Grid')
    if (layout.position != null && parent?.component !== 'Overlay') add(id, 'layout-misuse', 'layout.position only applies inside an Overlay')
    if (layout.span != null && parent?.component === 'Grid' && typeof parent.columns === 'number' && layout.span > parent.columns) {
      add(id, 'layout-misuse', `layout.span ${layout.span} is more than the Grid's ${parent.columns} columns`)
    }

    if (n.component === 'Grid' && (n.children?.length ?? 0) >= 2) {
      const spans = n.children!.filter((c) => nodes[c]).map((c) => resolved(c).layout?.span ?? 1)
      if (spans[0]! > 1 && spans.every((x) => x === spans[0])) {
        add(id, 'uniform-span', `All ${spans.length} items have the same span; set Grid.columns to items per row and remove the spans, so one override changes it per layout`)
      }
    }
    if (n.component === 'Button' && !n.label) add(id, 'missing-label', 'Button has no label')
    if (n.component === 'IconButton' && !n.label) add(id, 'missing-label', 'IconButton has no label (its accessible name)')
    if (n.component === 'Text' && (n.text == null || n.text === '')) add(id, 'missing-label', 'Text is empty')
    if (CONTAINERS.has(n.component) && n.component !== 'Instance' && !n.children?.length) add(id, 'empty-container', `${n.component} has no children`)
    if (n.component === 'Button' && (n.variant ?? 'primary') === 'primary' && !n.disabled) primaries.push(id)

    const floating = parent?.component === 'Overlay' && layout.position != null
    if (!CONTAINERS.has(n.component) && !FULL_BLEED.has(n.component) && !floating && inset < MIN_INSET) {
      add(id, 'edge-inset', `${n.component} sits ${inset}px from the screen edge; give a parent padding 'md' (16) or more`)
    }

    const nowCapped = capped || layout.maxWidth != null
    if (wide && FORM_FIELDS.has(n.component) && !nowCapped) wideFields.push(id)

    // Row stacks and multi-column grids already split the width.
    const splits =
      (n.component === 'Stack' && n.direction === 'row') ||
      (n.component === 'Card' && n.direction === 'row') ||
      (n.component === 'Grid' && (typeof n.columns !== 'number' || n.columns > 1))
    for (const c of n.children ?? []) {
      if (nodes[c]) walk(c, n, FULL_BLEED.has(n.component) ? MIN_INSET : inset + insetOf(n), nowCapped || splits)
    }
  }
  walk(root, null, 0, false)
  if (ctx.tokens) lintA11y(root, nodes, resolved, { tokens: ctx.tokens, touch: v.platform === 'mobile' }, add)

  if (primaries.length > 1) {
    add(primaries[1], 'multiple-primary', `${primaries.length} primary buttons (${primaries.join(', ')}); make the rest secondary or tertiary`)
  }
  if (wideFields.length) {
    add(wideFields[0], 'wide-form', `${wideFields.length} form field(s) span the full ${v.platform} width; set layout.maxWidth (e.g. 400) on the form column`)
    wideFields = []
  }

  const rootNode = resolved(root)
  // Sheets and dialogs open over the screen, so they may follow the TabBar.
  const kids = (rootNode.children ?? []).filter((c) => nodes[c] && !MODALS.has(nodes[c]!.component))
  const bars = (name: string) => Object.keys(nodes).filter((id) => nodes[id]!.component === name)
  const tops = bars('TopBar')
  const tabs = bars('TabBar')
  if (tops.length > 1) add(tops[1], 'bar-placement', `${tops.length} TopBars on one screen`)
  if (tabs.length > 1) add(tabs[1], 'bar-placement', `${tabs.length} TabBars on one screen`)
  if (tops.length === 1 && kids[0] !== tops[0]) add(tops[0], 'bar-placement', 'TopBar should be the first child of the root')
  if (tabs.length === 1 && kids.at(-1) !== tabs[0]) add(tabs[0], 'bar-placement', 'TabBar should be the last child of the root')
  return out
}

export function lintScreen(screen: MobileScreen, platforms: TargetPlatform[], screenIds?: Set<string>, ctx: LintContext = {}): LintIssue[] {
  if (!screen.root || !screen.nodes) {
    return screen.elements?.length || screen.landscapeElements?.length
      ? [{ screenId: screen.id, rule: 'legacy-screen', severity: 'info', message: 'Legacy absolute elements; rebuild with replaceTree' }]
      : []
  }
  const { root, nodes } = screen
  const variants = variantsFor(platforms.length ? platforms : ['mobile'])
  // Each layout variant, in the default state and every screen state.
  const states = [{ name: 'default', nodes }, ...(screen.states ?? []).map((st) => ({ name: st.name, nodes: applyScreenState(nodes, st) }))]
  const merged = new Map<string, LintIssue & { seen: string[] }>()
  for (const st of states) {
    for (const v of variants) {
      const where = st.name === 'default' ? v.key : `${v.key} · ${st.name}`
      for (const issue of lintVariant(screen.id, root, st.nodes, v, ctx)) {
        const key = `${issue.rule}|${issue.nodeId}|${issue.message}`
        const prev = merged.get(key)
        if (prev) prev.seen.push(where)
        else merged.set(key, { ...issue, seen: [where] })
      }
    }
  }
  const variantIssues = [...merged.values()].map(({ seen, ...issue }) =>
    seen.length === variants.length * states.length ? issue : { ...issue, where: seen },
  )
  return [...lintStatic(screen.id, nodes, screenIds, ctx), ...variantIssues]
}

/** Where screen `from` can go: navigate targets of its nodes, and whether it has a back action. */
export function linksFrom(screen: MobileScreen | undefined): { to: Set<string>; back: boolean } {
  const to = new Set<string>()
  let back = false
  for (const n of Object.values(screen?.nodes ?? {})) {
    if (n.action?.type === 'navigate') to.add(n.action.to)
    if (n.action?.type === 'back') back = true
  }
  return { to, back }
}

/** Journey steps that aren't connected: no navigate from step i to i+1 (or a back to step i-1). */
export function journeyGaps(scene: Scene, journey: Journey): { index: number; from: string; to: string }[] {
  const byId = new Map(scene.screens.map((s) => [s.id, s]))
  const gaps: { index: number; from: string; to: string }[] = []
  journey.steps.forEach((from, i) => {
    const to = journey.steps[i + 1]
    if (to === undefined || !byId.has(from) || !byId.has(to)) return
    const links = linksFrom(byId.get(from))
    const isBack = links.back && journey.steps[i - 1] === to
    if (!links.to.has(to) && !isBack) gaps.push({ index: i, from, to })
  })
  return gaps
}

function lintJourneys(scene: Scene): LintIssue[] {
  const out: LintIssue[] = []
  for (const j of scene.journeys ?? []) {
    for (const g of journeyGaps(scene, j)) {
      out.push({
        screenId: g.from,
        rule: 'journey-gap',
        severity: 'warning',
        message: `Journey "${j.name}": step ${g.index + 1} (${g.from}) has nothing that navigates to step ${g.index + 2} (${g.to}); add an action to a button or link`,
      })
    }
  }
  return out
}

const ORDER: Record<LintSeverity, number> = { error: 0, warning: 1, info: 2 }

/** `ctx`: what the server knows about the active project (custom tones, …); components come from the scene. */
export function lintScene(scene: Scene, platforms: TargetPlatform[], screenIds?: string[], ctx: LintContext = {}): LintReport {
  const full: LintContext = { ...ctx, components: scene.components ?? [] }
  const screens = screenIds ? scene.screens.filter((s) => screenIds.includes(s.id)) : scene.screens
  const ids = new Set(scene.screens.map((s) => s.id))
  const inScope = new Set(screens.map((s) => s.id))
  const issues = [
    ...screens.flatMap((s) => lintScreen(s, platforms, ids, full)),
    ...lintJourneys(scene).filter((i) => inScope.has(i.screenId)),
  ].sort((a, b) => ORDER[a.severity] - ORDER[b.severity])
  const count = (s: LintSeverity) => issues.filter((i) => i.severity === s).length
  return {
    issues,
    summary: { screens: screens.length, errors: count('error'), warnings: count('warning'), info: count('info') },
  }
}
