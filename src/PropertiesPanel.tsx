/**
 * Properties of the selected layout-tree node, editable in place.
 *
 * Scope: "All layouts" edits the node itself; the current layout (e.g. Mobile
 * landscape, Web) writes into that node's `overrides`, so a screen can be
 * customised per orientation / platform without touching the others.
 * Values overridden for the layout you're looking at get a dot and a reset.
 * Every edit is a normal `updateNode` mutation, so ⌘Z undoes it.
 */
import { useRef, useState, type ReactNode } from 'react'
import { useDesignSystem } from './design-system/DesignSystemContext'
import { ICON_NAMES } from './icons/glyphs'
import type { TargetPlatform } from './projects/types'
import type { SceneMutation } from './scene/mutations'
import { resolveNode } from './scene/tree/ops'
import { PROPS, SPACE, STYLE_RADII, TONES, type OverrideKey, type PropType, type TreeNode } from './scene/tree/types'
import { COLOR_KEYS } from './design-system/custom-tokens'
import { motionPlatformForDevice } from './motion/platform'
import { screenModal } from './motion/scene'
import { defaultTransition } from './motion/transitions'
import { TRANSITION_NOTES, TRANSITIONS, type MotionPlatform, type TransitionIntent } from './motion/types'
import type { MobileScreen, Scene } from './scene/types'

type Mutate = (m: SceneMutation | SceneMutation[]) => Promise<Scene>

const ALIGNS = ['start', 'center', 'end', 'stretch'] as const
const ASPECTS = ['1:1', '4:3', '3:2', '16:9', '3:4'] as const
const PLATFORM_LABEL: Record<TargetPlatform, string> = { mobile: 'Mobile', web: 'Web', desktop: 'Desktop' }

/** Layout keys editable in the panel (position is Overlay-only and stays with agents). */
type LayoutField = 'grow' | 'align' | 'maxWidth' | 'span'
const LAYOUT_TYPES: Record<LayoutField, PropType> = {
  grow: 'boolean',
  align: ALIGNS,
  maxWidth: 'number',
  span: 'number',
}

function parentOf(nodes: Record<string, TreeNode>, id: string) {
  return Object.values(nodes).find((n) => n.children?.includes(id))
}

export function PropertiesPanel({
  scene,
  screen,
  nodeId,
  platform,
  mutate,
  open,
  onOpenChange,
  onFocusScreen,
}: {
  scene: Scene
  screen: MobileScreen
  nodeId: string
  platform: TargetPlatform
  mutate: Mutate
  open: boolean
  onOpenChange: (open: boolean) => void
  onFocusScreen: (screenId: string) => void
}) {
  const [scope, setScope] = useState<'all' | 'layout'>('all')
  const nodes = screen.nodes ?? {}
  const node = nodes[nodeId]
  if (!node) return null

  const orientation = platform === 'mobile' ? (screen.orientation ?? 'portrait') : 'portrait'
  // Overrides that apply to what's on screen: the platform, then platform:orientation.
  const layerKeys: OverrideKey[] =
    platform === 'mobile' ? ['mobile', `mobile:${orientation}`] : [platform]
  const writeKey: OverrideKey = platform === 'mobile' ? `mobile:${orientation}` : platform
  const layoutLabel = platform === 'mobile' ? `${PLATFORM_LABEL.mobile} ${orientation}` : PLATFORM_LABEL[platform]
  const resolved = resolveNode(node, platform, orientation)
  const parent = parentOf(nodes, nodeId)

  const layers = layerKeys.map((k) => [k, node.overrides?.[k]] as const).filter(([, l]) => !!l)
  const overriddenIn = (prop: string, layout: boolean): OverrideKey[] =>
    layers
      .filter(([, l]) => (layout ? (l!.layout as Record<string, unknown> | undefined)?.[prop] : (l as Record<string, unknown>)[prop]) !== undefined)
      .map(([k]) => k)

  const update = (props: Record<string, unknown>) =>
    void mutate({ op: 'updateNode', screenId: screen.id, nodeId, props })

  const write = (prop: string, value: unknown, layout: boolean) => {
    const v = value === '' || value === undefined ? null : value
    const change = layout ? { layout: { [prop]: v } } : { [prop]: v }
    update(scope === 'all' ? change : { overrides: { [writeKey]: change } })
  }

  const reset = (prop: string, layout: boolean) => {
    const keys = overriddenIn(prop, layout)
    if (!keys.length) return
    update({
      overrides: Object.fromEntries(keys.map((k) => [k, layout ? { layout: { [prop]: null } } : { [prop]: null }])),
    })
  }

  const resetAll = () => {
    if (!layers.length) return
    update({ overrides: Object.fromEntries(layers.map(([k]) => [k, null])) })
  }

  const row = (prop: string, type: PropType, layout: boolean): ReactNode => {
    const value = layout ? (resolved.layout as Record<string, unknown> | undefined)?.[prop] : resolved[prop]
    const over = overriddenIn(prop, layout)
    // Remount the editor when what it shows changes (node, scope, layout or value).
    const k = `${nodeId}|${prop}|${scope}|${writeKey}|${JSON.stringify(value)}`
    return (
      <div className={`props-row ${over.length ? 'is-overridden' : ''}`} key={`${layout ? 'layout.' : ''}${prop}`}>
        <label title={layout ? `layout.${prop}` : prop}>{prop}</label>
        <div className="props-field">
          <Field key={k} type={type} value={value} onChange={(v) => write(prop, v, layout)} />
        </div>
        {over.length ? (
          <button
            type="button"
            className="props-reset"
            title={`Overridden in ${over.join(', ')}: reset to all layouts`}
            onClick={() => reset(prop, layout)}
          >
            ●
          </button>
        ) : (
          <span className="props-reset-spacer" />
        )}
      </div>
    )
  }

  // Instance: props / variant are records edited per key below; `of` picks the component.
  const propEntries = Object.entries(PROPS[node.component] ?? {}).filter(([, t]) => t !== 'record' && !(node.component === 'Instance'))
  const def = node.component === 'Instance' ? scene.components?.find((c) => c.name === node.of) : undefined

  /** Write one key of an Instance's `props` / `variant` record (in the chosen scope). */
  const writeNested = (key: 'props' | 'variant' | 'style', sub: string, value: unknown) => {
    const v = value === '' || value === undefined ? null : key === 'style' && sub === 'elevation' ? Number(value) : value
    const base = (scope === 'all' ? node[key] : (node.overrides?.[writeKey] as Record<string, unknown> | undefined)?.[key]) as Record<string, unknown> | undefined
    const next: Record<string, unknown> = { ...(base ?? {}) }
    if (v === null) delete next[sub]
    else next[sub] = v
    const val = Object.keys(next).length ? next : null
    update(scope === 'all' ? { [key]: val } : { overrides: { [writeKey]: { [key]: val } } })
  }
  const nestedRow = (key: 'props' | 'variant' | 'style', sub: string, type: PropType, fallback: unknown): ReactNode => {
    const value = ((resolved[key] ?? {}) as Record<string, unknown>)[sub] ?? fallback
    return (
      <div className="props-row" key={`${key}.${sub}`}>
        <label title={`${key}.${sub}`}>{sub}</label>
        <div className="props-field">
          <Field key={`${nodeId}|${key}.${sub}|${scope}|${JSON.stringify(value)}`} type={type} value={value} onChange={(v) => writeNested(key, sub, v)} />
        </div>
        <span className="props-reset-spacer" />
      </div>
    )
  }
  const layoutFields = (Object.keys(LAYOUT_TYPES) as LayoutField[]).filter(
    (f) => f !== 'span' || parent?.component === 'Grid',
  )

  if (!open) {
    return (
      <button type="button" className="props-panel-tab" onClick={() => onOpenChange(true)} title="Show properties">
        Properties
      </button>
    )
  }

  return (
    <aside className="props-panel" aria-label="Properties">
      <header className="props-head">
        <div>
          <strong>{node.component}</strong>
          <code title="Node id">{nodeId}</code>
        </div>
        <button type="button" className="chrome-btn" onClick={() => onOpenChange(false)} aria-label="Hide properties">
          ✕
        </button>
      </header>

      <div className="props-scope" role="radiogroup" aria-label="Apply edits to">
        <button type="button" role="radio" aria-checked={scope === 'all'} className={scope === 'all' ? 'is-active' : ''} onClick={() => setScope('all')}>
          All layouts
        </button>
        <button type="button" role="radio" aria-checked={scope === 'layout'} className={scope === 'layout' ? 'is-active' : ''} onClick={() => setScope('layout')}>
          {layoutLabel} only
        </button>
      </div>
      <p className="props-hint">
        {scope === 'all'
          ? 'Edits apply everywhere unless a layout overrides them (●).'
          : `Edits apply to ${layoutLabel.toLowerCase()} only; ● resets to all layouts.`}
        {layers.length > 0 && (
          <>
            {' '}
            <button type="button" className="props-link" onClick={resetAll}>
              Reset {layoutLabel.toLowerCase()}
            </button>
          </>
        )}
      </p>

      <section>
        <h3>Interaction</h3>
        <div className="props-row">
          <label title="action (same on every layout)">on tap</label>
          <div className="props-field">
            <select
              value={node.action?.type === 'navigate' ? `nav:${node.action.to}` : node.action?.type === 'back' ? 'back' : ''}
              onChange={(e) => {
                const v = e.target.value
                const transition = node.action?.type === 'navigate' ? node.action.transition : undefined
                update({
                  action:
                    v === '' ? null : v === 'back' ? { type: 'back' } : { type: 'navigate', to: v.slice(4), ...(transition ? { transition } : {}) },
                })
              }}
            >
              <option value="">— nothing</option>
              <option value="back">← Back</option>
              {scene.pages.map((pg) => {
                const list = scene.screens.filter((x) => x.pageId === pg.id && x.id !== screen.id)
                return list.length ? (
                  <optgroup key={pg.id} label={pg.name}>
                    {list.map((x) => (
                      <option key={x.id} value={`nav:${x.id}`}>
                        → {x.name ?? x.id}
                      </option>
                    ))}
                  </optgroup>
                ) : null
              })}
              {node.action?.type === 'navigate' && !scene.screens.some((x) => x.id === (node.action as { to: string }).to) && (
                <option value={`nav:${node.action.to}`}>⚠ {node.action.to} (missing)</option>
              )}
            </select>
          </div>
          {node.action?.type === 'navigate' && scene.screens.some((x) => x.id === (node.action as { to: string }).to) ? (
            <button
              type="button"
              className="props-go"
              title="Go to that screen"
              onClick={() => onFocusScreen((node.action as { to: string }).to)}
            >
              ↗
            </button>
          ) : (
            <span className="props-reset-spacer" />
          )}
        </div>
        {node.action?.type === 'navigate' && (
          <TransitionRow
            action={node.action}
            platform={motionPlatformForDevice(screen.deviceId)}
            target={scene.screens.find((x) => x.id === (node.action as { to: string }).to)}
            onChange={(action) => update({ action })}
          />
        )}
      </section>
      {node.component === 'Instance' && (
        <section>
          <h3>Component</h3>
          <div className="props-row">
            <label title="of">of</label>
            <div className="props-field">
              <select value={String(node.of ?? '')} onChange={(e) => update({ of: e.target.value || null })}>
                <option value="">—</option>
                {(scene.components ?? []).map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            {def ? (
              <button type="button" className="props-go" title="Detach: turn this instance into plain nodes" onClick={() => void mutate({ op: 'detachInstance', screenId: screen.id, nodeId })}>
                ⤓
              </button>
            ) : (
              <span className="props-reset-spacer" />
            )}
          </div>
          {def && Object.entries(def.variants ?? {}).map(([axis, v]) => nestedRow('variant', axis, v.options, v.default ?? v.options[0]))}
          {def && Object.entries(def.props ?? {}).map(([k, pd]) => nestedRow('props', k, pd.type, pd.default))}
          {def?.description && <p className="props-hint">{def.description}</p>}
        </section>
      )}
      {propEntries.length > 0 && (
        <section>
          <h3>Props</h3>
          {propEntries.map(([p, t]) => row(p, t, false))}
        </section>
      )}
      <section>
        <h3 title="Emphasis from design tokens (hi-fi only)">Style</h3>
        <StyleRows render={(roles) => (
          <>
            {nestedRow('style', 'background', roles, undefined)}
            {nestedRow('style', 'border', roles, undefined)}
            {nestedRow('style', 'text', roles, undefined)}
            {nestedRow('style', 'radius', STYLE_RADII, undefined)}
            {nestedRow('style', 'elevation', ['0', '1', '2', '3'], undefined)}
          </>
        )} />
      </section>
      <section>
        <h3>Layout</h3>
        {layoutFields.map((f) => row(f, LAYOUT_TYPES[f], true))}
      </section>
    </aside>
  )
}

/** One editor per prop type (from the catalog). Empty = remove the value. */
function Field({ type, value, onChange }: { type: PropType; value: unknown; onChange: (v: unknown) => void }) {
  const select = (options: readonly string[], current = value) => (
    <select value={current == null ? '' : String(current)} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  )

  if (Array.isArray(type)) return select(type)
  switch (type) {
    case 'boolean':
      return (
        <select
          value={value === true ? 'true' : value === false ? 'false' : ''}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value === 'true')}
        >
          <option value="">—</option>
          <option value="true">on</option>
          <option value="false">off</option>
        </select>
      )
    case 'scrim': {
      // Presets here; a tuned { color, opacity, blur } comes from the agent and shows as "custom".
      if (value && typeof value === 'object') return <span className="props-readonly">custom · edit via agent</span>
      const current = value === true ? 'default' : value === false ? 'off' : value == null ? '' : String(value)
      return (
        <select
          value={current}
          onChange={(e) => onChange(e.target.value === '' ? null : e.target.value === 'off' ? false : e.target.value)}
        >
          <option value="">— (theme)</option>
          <option value="default">default</option>
          <option value="strong">strong</option>
          <option value="blur">blur</option>
          <option value="off">off</option>
        </select>
      )
    }
    case 'space':
      return select(Object.keys(SPACE))
    case 'padding':
      if (Array.isArray(value)) {
        const [v, h] = value as [string, string]
        return (
          <span className="props-pair">
            <select value={v} onChange={(e) => onChange([e.target.value || 'none', h])} title="vertical">
              {Object.keys(SPACE).map((o) => <option key={o}>{o}</option>)}
            </select>
            <select value={h} onChange={(e) => onChange([v, e.target.value || 'none'])} title="horizontal">
              {Object.keys(SPACE).map((o) => <option key={o}>{o}</option>)}
            </select>
          </span>
        )
      }
      return select(Object.keys(SPACE))
    case 'icon':
      return select(ICON_NAMES)
    case 'aspect':
      return select(ASPECTS)
    case 'tone':
      return <ToneSelect render={select} />
    case 'number':
    case 'unit':
    case 'percent':
    case 'index':
      return (
        <TextInput
          value={value == null ? '' : String(value)}
          inputMode="decimal"
          onCommit={(s) => onChange(s.trim() === '' ? null : Number(s))}
          valid={(s) => s.trim() === '' || Number.isFinite(Number(s))}
        />
      )
    case 'icons':
    case 'strings':
      return (
        <TextInput
          value={Array.isArray(value) ? value.join(', ') : value == null ? '' : String(value)}
          placeholder="a, b, c"
          onCommit={(s) => onChange(s.trim() === '' ? null : s.split(',').map((x) => x.trim()).filter(Boolean))}
        />
      )
    case 'tabItems':
      return <span className="props-readonly">{Array.isArray(value) ? `${value.length} items` : '—'} · edit via agent</span>
    default:
      return <TextInput value={value == null ? '' : String(value)} onCommit={(s) => onChange(s)} />
  }
}

/** Colour roles of the pack plus the custom design system's roles, for `style`. */
function StyleRows({ render }: { render: (roles: readonly string[]) => ReactNode }) {
  const custom = Object.keys(useDesignSystem().pack.tokens.color.custom ?? {})
  return <>{render([...COLOR_KEYS, ...custom])}</>
}

/** Built-in tones plus the custom design system's roles (tokens.json color.custom). */
function ToneSelect({ render }: { render: (options: readonly string[]) => ReactNode }) {
  const custom = Object.keys(useDesignSystem().pack.tokens.color.custom ?? {})
  return <>{render([...TONES, ...custom])}</>
}

/** Text box that commits on Enter / blur, and reverts on Escape. */
function TextInput({
  value,
  onCommit,
  valid = () => true,
  placeholder,
  inputMode,
}: {
  value: string
  onCommit: (v: string) => void
  valid?: (v: string) => boolean
  placeholder?: string
  inputMode?: 'decimal'
}) {
  const [draft, setDraft] = useState(value)
  const cancelled = useRef(false)
  const commit = () => {
    if (!cancelled.current && draft !== value && valid(draft)) onCommit(draft)
    else setDraft(value)
    cancelled.current = false
  }
  return (
    <input
      value={draft}
      placeholder={placeholder}
      inputMode={inputMode}
      className={valid(draft) ? '' : 'is-invalid'}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          cancelled.current = true
          ;(e.target as HTMLInputElement).blur()
        }
      }}
    />
  )
}

/** How a navigate plays: its intent, or the default for the target and the screen's platform. */
function TransitionRow({
  action,
  platform,
  target,
  onChange,
}: {
  action: { type: 'navigate'; to: string; transition?: TransitionIntent }
  platform: MotionPlatform
  target: MobileScreen | undefined
  onChange: (action: { type: 'navigate'; to: string; transition?: TransitionIntent }) => void
}) {
  return (
    <div className="props-row">
      <label title="How it plays; each platform plays its native version (device preview, share Play)">transition</label>
      <div className="props-field">
        <select
          value={action.transition ?? ''}
          title={action.transition ? TRANSITION_NOTES[action.transition] : undefined}
          onChange={(e) => {
            const t = e.target.value as TransitionIntent | ''
            onChange({ type: 'navigate', to: action.to, ...(t ? { transition: t } : {}) })
          }}
        >
          <option value="">default ({defaultTransition(platform, screenModal(target))})</option>
          {TRANSITIONS.map((t) => (
            <option key={t} value={t} title={TRANSITION_NOTES[t]}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <span className="props-reset-spacer" />
    </div>
  )
}
