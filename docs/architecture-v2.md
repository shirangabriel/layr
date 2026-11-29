# Layr architecture v2 — semantic screens, real design systems

Status: **step 1 implemented** (tree format, ops, Wireframe/token renderer; screens opt in via `root` + `nodes`, legacy `elements` still render) · Scene schema: `version: 2`

## Goal

> The agent says **what** is on a screen. Layr decides **how** it looks.

One screen document carries a project from sketch to UI:

1. **Wireframe phase.** The design system is `wireframe`. The user and agent shape flows and
   structure: add, delete, reorder screens and components.
2. **UI phase.** The user picks a design system (Material, Fluent, …) from a dropdown, sets the
   grid, color and font. **The JSON does not change.** Switching systems is a re-render.

Popular design systems are used **as they ship** (their npm packages, at a pinned version),
not re-implemented. Layr tells you when a newer version is available.

## Fidelity is not a design system

| Setting | Question | Options | Stored |
| --- | --- | --- | --- |
| **Fidelity** | How finished is it? | `wireframe` · `hifi` | `project.json` |
| **Design system** | What does it look like finished? | Material · Apple · … | per project (step 2) |
| **Theme** | Which brand? | color, font, mode | per project (step 2) |

- `wireframe` renders every screen as a **rough sketch** (rough.js strokes seeded per node, the
  Architects Daughter handwriting font, paper and graphite, one blue "marker" accent). It's
  deliberately unfinished-looking so reviews stay on structure and flow. Layr owns it; no library
  and no versions are involved.
- `hifi` renders through the chosen design system's adapter.
- It's a view toggle, not a one-way phase: the JSON is identical, so users flip back and forth.
  New projects start in `wireframe`. The design system and theme stay remembered (dimmed) while
  sketching.
- API: `POST /api/projects/fidelity { fidelity }`, MCP `layr_set_fidelity`.
- Code: `src/elements/tree/sketch.tsx` (renderer), `SketchParts.tsx`, `sketch-tokens.ts`;
  layout is shared with hi-fi via `shared.ts`.

Later: wireframe-only annotation components (sticky notes) and a side-by-side wireframe/hi-fi compare.

## What changes from v1

| v1 (today) | v2 |
| --- | --- |
| Absolute `x, y, width, height` on every element | Layout tree: `Stack` / `Grid` containers; the browser computes positions |
| Separate `elements` / `landscapeElements`, fanned out per platform | **One tree per screen**, with per-platform / orientation **overrides** |
| Variants inferred from hex values (`background: '#F2F2F4'` = secondary) | Explicit `variant`, `role`, `state` |
| Style props in JSON (`borderRadius`, `background`, …), mostly ignored | **No style in JSON.** Theme is project-level |
| 6 element types | A catalog of ~25 components (A2UI-aligned) |
| Design system = token skin over one renderer | Design system = **adapter mapping catalog → real library components** |
| Spacing rules enforced by prompt | Spacing is a token scale; lint endpoint reports violations |

## Layers

```
 Agent (any)                      Layr
 ───────────                      ─────────────────────────────────────────────
 screen tree  ── mutate ──►  Scene store (.layr/projects/<id>/scene.json)
 (components,                     │
  variants,                       ├─ Layout engine   CSS flex/grid in the artboard; grid system per device
  structure)                      ├─ DS adapter      catalog → library components (pinned version)
                                  ├─ Theme           primary color, font, density, mode → library theming API
                                  └─ Canvas          pages, screens, devices, flows, comments, selection
```

The canvas chrome (pages, devices, status bar, comments, flows) stays Layr-owned and
is unchanged in spirit. Only **screen content** gets the new model.

## Scene v2

### Screen

```jsonc
{
  "id": "sign-in",
  "name": "Sign in",
  "pageId": "page-auth",
  "x": 80, "y": 80,                    // canvas position only
  "layouts": {                          // frame per platform (device, orientation, chrome)
    "mobile": { "deviceId": "iphone-14", "orientation": "portrait", "statusBar": true, "homeIndicator": true },
    "web":    { "deviceId": "web-1440" }
  },
  "root": "sign-in/root",
  "nodes": { /* flat map: id → node */ }
}
```

The node tree is **flat with id references** (adjacency list, as in A2UI). That makes
agent mutations small and stable: `addNode(parentId, node, index)`, with no deep JSON
patching, and component ids stay stable across platforms by construction.

### Node

```jsonc
{
  "id": "sign-in/cta",
  "component": "Button",
  "variant": "primary",                 // semantic, defined by the catalog
  "label": "Sign in",
  "icon": "arrow-right",                // glyph name from src/icons/glyphs.ts
  "children": [],                       // containers only
  "layout": { "span": 12, "align": "stretch" },  // how it sits in its parent
  "overrides": {                        // optional; layout + content props only
    "web":              { "layout": { "span": 6 } },
    "mobile:landscape": { "layout": { "span": 6 } }
  }
}
```

Override keys: `<platform>` or `<platform>:<orientation>`. Most specific wins. This
replaces `landscapeElements` and per-platform element copies: landscape becomes
"the same tree, laid out differently", e.g. a root `Stack` that switches
`direction: column → row`.

### Spacing and sizing are tokens

Containers take `gap` / `padding` as **scale tokens**, not pixels:

| token | `none` | `xs` | `sm` | `md` | `lg` | `xl` | `2xl` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| px | 0 | 4 | 8 | 16 | 24 | 32 | 48 |

So the 8pt rhythm and the symmetric 24 side inset hold by construction. Raw pixel
values are allowed only on `Overlay` children (free placement) and `Image` sizes.

### Grid system

Each device preset gets a grid (`src/scene/devices.ts`). Users can change it per project.

| class | columns | margin | gutter |
| --- | --- | --- | --- |
| mobile (< 600) | 4 | 24 | 16 |
| tablet (600–1024) | 8 | 32 | 24 |
| web / desktop (≥ 1024) | 12 | auto (max 1200 content) | 24 |

`Grid` children set `layout.span` (columns). The canvas can toggle a column overlay
(like Figma's layout grid). Spans are resolved per platform, so `span: 4` on mobile is
full width, and on web it's a third.

## Catalog v1

The canonical list of components the agent may use. It is aligned with the A2UI basic
catalog (names and shapes) so that exporting to A2UI is a mapping, not a rewrite.

| Group | Components |
| --- | --- |
| Layout | `Stack` (direction, gap, padding, align, justify, scroll), `Grid`, `Card`, `List` (+ item template), `Divider`, `Spacer`, `Overlay` (free placement) |
| Content | `Text` (role: `display`, `title`, `headline`, `body`, `label`, `caption`; tone: `default`, `muted`, `danger`), `Icon`, `Image`, `Avatar`, `Badge` |
| Inputs | `Button` (variant: `primary`, `secondary`, `tertiary`, `danger`; size), `IconButton`, `TextField` (kind: text, email, password, search; state), `Checkbox`, `Switch`, `Radio`, `Select`, `Slider`, `SegmentedControl` |
| Navigation | `TopBar` (title, leading/trailing actions), `TabBar` (items), `Tabs`, `Link` |
| Feedback | `ProgressBar`, `ProgressRing`, `Pagination` (dots) |

Each component has a JSON Schema (props, allowed variants, allowed children). The
catalog is served to agents. See [Agent API](#agent-api).

**Extended components.** A design system may add its own components (e.g. Material
`FAB`, Apple `GroupedList`). They live in that adapter's extension catalog with
`fallback` (a catalog composition), so other systems still render something sensible.

## Design system adapters

```ts
interface DesignSystemAdapter {
  id: string                       // 'wireframe' | 'material-web' | 'fluent' | …
  name: string
  /** Upstream library, if any. Wireframe has none. */
  package?: { npm: string; version: string; changelog?: string }

  /** Catalog coverage: which components render natively here. */
  supports: ComponentName[]
  extensions?: CatalogExtension[]

  /** Project theme → library theme (CSS vars, provider props, …). */
  theme(input: ThemeInput): AdapterTheme
  Provider?: React.FC<{ theme: AdapterTheme; children: React.ReactNode }>

  /** One renderer per supported component. Receives resolved semantic props. */
  render: Partial<Record<ComponentName, React.FC<NodeRenderProps>>>
}

interface ThemeInput {
  primary: string                  // seed color
  font?: string                    // Google Font id
  mode: 'light' | 'dark'
  density?: 'compact' | 'default' | 'comfortable'
  radius?: 'sharp' | 'default' | 'round'   // only if the system allows it
}
```

Adapters stay **thin**: they map semantic props to the library's own API and stop
there. Example for `Button`:

| Layr | Material Web | Fluent UI | Wireframe |
| --- | --- | --- | --- |
| `variant: primary` | `<md-filled-button>` | `<Button appearance="primary">` | Layr sketch box |
| `variant: secondary` | `<md-outlined-button>` | `<Button>` | dashed box |
| `variant: tertiary` | `<md-text-button>` | `<Button appearance="subtle">` | underlined text |

Theming goes through the library's own system. For example, Material builds its whole
color scheme from the seed color via `@material/material-color-utilities`. Layr
passes values through and never restyles library components with its own CSS.

Components the adapter doesn't support render via the catalog `fallback`, or in the
worst case as a labelled placeholder, never as an error.

### Candidate systems

| System | Library | Notes |
| --- | --- | --- |
| Material 3 | `@material/web` | Web components; official; first real adapter |
| Fluent 2 | `@fluentui/react-components` | Official React library |
| shadcn/ui | Radix + Tailwind | Popular for web products |
| Apple HIG | **no official web library** | Decide: community kit (Konsta UI / Framework7 iOS theme) vs. keeping a Layr-owned adapter |

## Versions

A project pins its system:

```json
// .layr/projects/<id>/project.json
"designSystem": { "id": "material-web", "version": "2.3.0" }
```

- **Loading, stage 1:** Layr ships one tested version of each library as a dependency.
  The pin records it. Simple, and works offline.
- **Loading, stage 2:** load any pinned version at runtime (versioned ES module imports,
  cached under `~/.layr/ds/<npm>@<version>/`). This lets projects stay on old versions
  and preview new ones.
- **Update check:** on start, Layr asks the npm registry for the package's latest
  version (`GET https://registry.npmjs.org/<npm>`; only the package name is sent).
  If newer, the canvas shows *"Material 2.4.0 available, preview / upgrade"* with
  the changelog link. **Preview** renders the current page on the new version beside
  the pinned one. **Upgrade** updates the pin.
- Adapters declare the version range they are tested against. Outside it, Layr warns.

## Rendering and the canvas

- Each artboard renders its tree as real DOM inside the device frame. Positions come
  from CSS flex/grid, so there is **no layout math anywhere**: not in Layr, not in the agent.
- Every rendered node carries `data-node-id`. Selection, hover, comments pins and the
  Option-key inspect overlay read **measured** rects (`getBoundingClientRect`), not
  stored coordinates.
- Direct manipulation changes structure, not pixels: drag to reorder within a `Stack`,
  drag across containers to re-parent, resize changes `span`. Free placement only
  inside `Overlay`.
- Screen chrome (status bar, home indicator) stays Layr-owned. The artboard's
  content area excludes it, so "content starts below the status bar" is automatic.

## Agent API

New mutation ops (`POST /api/scene/mutate`, `layr_mutate_scene`):

| op | payload |
| --- | --- |
| `addNode` | `screenId`, `parentId`, `node`, `index?` |
| `updateNode` | `screenId`, `nodeId`, `props` (`overrides` keyed as above) |
| `moveNode` | `screenId`, `nodeId`, `parentId`, `index` |
| `removeNode` | `screenId`, `nodeId` (removes subtree) |
| `replaceTree` | `screenId`, `root`, `nodes` (bulk create, e.g. a whole wireframe) |

Screen / page ops are unchanged.

New read endpoints (and MCP tools):

- `GET /api/v1/catalog`: the components, props schemas and variants available
  **in the active design system** (core and extensions). This is how the agent knows
  what it can use without reading Layr's source.
- `GET /api/v1/lint?screenId=…`: violations such as `unknown component`,
  `invalid variant`, `two primary buttons`, `text line > 600px on web`,
  `CTA below safe area`. Agents fix them in a loop. These replace most of the prose
  rules in `AGENTS.md`.
- `GET /api/v1/screens/:id/snapshot.png`: a rendered image, so the agent can look
  at what it made.

Layr's MCP `instructions` (sent on connect) shrink to: the workflow, the catalog
endpoint and the lint loop.

## Migration from v1

`scene.version: 1 → 2` runs once on load, keeping a backup at `scene.v1.json`.

1. Per screen and platform, sort `elements` by `y`, then `x`.
2. Wrap them in a root `Stack(direction: column, padding: lg)`. Group elements that
   share a row (overlapping `y` ranges) into `Stack(direction: row)`.
3. Convert `y` deltas into `gap` tokens, snapped to the nearest scale step.
4. Map types: `label → Text` (role from `fontSize`: ≥ 28 `title`, ≥ 20 `headline`,
   else `body`; muted color → `tone: muted`), `button → Button` (the old hex rule →
   `variant`), `textfield → TextField`, `image → Image`, `icon → Icon`,
   `pagination → Pagination`.
5. `landscapeElements` that differ from portrait become `mobile:landscape` overrides
   where they can be expressed that way. Otherwise the result is flagged in lint
   for review.

The migrated output is a good starting point, not pixel-identical. Old projects are
still readable, and the lint output shows what to tidy.

## Build plan

Each step is verified against `examples/sample-app` (Tally).

1. **Scene v2 + Wireframe adapter.** Types, node mutations, flat-tree renderer with
   `Stack`/`Grid`, the core catalog in Wireframe style, measured selection.
   *Done when:* an agent wireframes the Tally onboarding flow with `replaceTree`,
   with no coordinates in the JSON.
2. **Grid system + catalog/lint endpoints.** Device grids, column overlay, `/catalog`,
   `/lint`, MCP tools.
   *Done when:* the same Tally screens render correctly on mobile portrait, mobile
   landscape and web via overrides only.
3. **Material Web adapter + theming.** Seed color, font, light/dark through the
   library's theming.
   *Done when:* the dropdown flips Tally between Wireframe and Material with no JSON
   change.
4. **Version pin + update check + preview.**
5. **Second real system (Fluent or shadcn)** to prove the adapter interface. Decide on Apple.
6. **v1 migration**, then remove the v1 renderer.
7. **Export**: A2UI JSON first (a near 1:1 mapping), then React and SwiftUI code.

## Findings from step 1 (Tally test)

The same tree rendered in Wireframe, Apple and Material, on mobile portrait, mobile landscape
and web, with zero coordinates. Gaps to close in step 2:

- **No agent op for orientation / device.** The canvas uses `applyOrientationToScreen`
  client-side, while a raw `updateScreen` leaves chrome and spacing wrong. Add
  `setOrientation` and `setDevice` mutation ops.
- **Theme isn't project-level.** The design system is server-wide (`/api/design-system`), and
  primary color and font are browser `localStorage` only, so agents can't set them and other
  browsers don't see them. Move all three into `project.json`.
- **Text roles use one size scale for every system.** Adapters should own the type scale.
- **Platform switch re-spaced rows** (fixed in step 1). Vertical spacing between rows can still
  overlap when frame heights change.

## Decisions

- **Apple: Layr-owned adapter.** There is no official web library, and community kits are a
  fidelity and maintenance risk. Real Apple fidelity comes from SwiftUI export (step 7).
  SF Pro can't be bundled: use the system font on macOS and Inter as the fallback.
- **Library versions: local cache.** `~/.layr/ds/<npm>@<version>/`, populated on demand,
  integrity-checked. Not built until stage 2. Stage 1 bundles one tested version.
- **Free placement: `Overlay` only.** It covers FABs, badges, hero art and overlapping cards.
  Revisit with a per-node escape hatch only if designers hit real limits.

## Open questions

- **Data binding:** do we adopt A2UI's `@path` binding now (realistic sample data, list
  templates) or later? Lean: list templates in step 1, full binding later.
- **Tracking A2UI:** keep catalog names aligned and re-check at each A2UI release (v1.0
  broke compatibility with v0.9).
