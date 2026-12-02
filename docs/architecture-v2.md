# Layr architecture v2 — semantic screens, real design systems

Status: **steps 1–2 implemented** (tree format, ops, sketch + token renderers; frame ops, per-project theme, catalog and lint, layout grids, per-system type scales; legacy `elements` still render) · Scene schema: `version: 2`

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
| **Design system** | What does it look like finished? | Material · Apple · … | `project.json` → `theme.designSystem` |
| **Theme** | Which brand? | color, font (mode: step 3) | `project.json` → `theme.primaryColor`, `theme.font` |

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

Grids come from the frame width (`src/scene/grid.ts`, served in the catalog as `grids`).
Margins match the recommended root padding (`lg` on mobile).

| class | columns | margin | gutter |
| --- | --- | --- | --- |
| compact (< 600) | 4 | 24 | 16 |
| medium (600–1024) | 8 | 32 | 24 |
| expanded (≥ 1024) | 12 | 32 | 24 |

`Grid` children set `layout.span` (columns); a `Grid` without `columns` uses the frame's
count, so `span: 4` is full width on mobile and a third on web. ⌃G toggles a column overlay
on every screen (like Figma's layout grid). Later: per-project grid overrides.

## Catalog v1

The canonical list of components the agent may use. It is aligned with the A2UI basic
catalog (names and shapes) so that exporting to A2UI is a mapping, not a rewrite.

| Group | Components |
| --- | --- |
| Layout | `Stack` (direction, gap, padding, align, justify, scroll), `Grid`, `Card`, `List` (+ item template), `Divider`, `Spacer`, `Overlay` (free placement) |
| Content | `Text` (role: `display`, `title`, `headline`, `body`, `label`, `caption`; tone: `default`, `muted`, `danger`), `Icon`, `Image`, `Avatar`, `Badge` |
| Inputs | `Button` (variant: `primary`, `secondary`, `tertiary`, `danger`; size), `IconButton`, `TextField` (kind: text, email, password, search, multiline; state), `Checkbox`, `Switch`, `Radio`, `Select`, `Slider`, `SegmentedControl` |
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

### Properties panel

Selecting a node opens a panel of its props and layout, with editors generated from the
catalog's prop types. A scope switch picks where an edit goes: **All layouts** writes the node,
**<current layout> only** (Mobile landscape, Web, …) writes `overrides[<key>]`. Values overridden
for the visible layout are marked ●, and ● resets them. It's how a user customises a landscape or
web layout directly; agents do the same with `updateNode` overrides. `null` in `updateNode`
removes a key at any level (props, layout, override props, override layout).

### Flows and journeys

A node's `action` (`navigate` to a screen, or `back`) is the prototype link; the canvas draws it
as an arrow from the real button to the target screen (measured from the DOM, so it follows
layout). By default only the selection's arrows show; ⇧F shows all. `scene.journeys` are named,
ordered step lists across screens and pages. Highlighting one numbers its screens, dims the
rest, draws linked steps in purple and unlinked steps as dashed "no link" arrows (lint:
`journey-gap`). Edit from the properties panel ("On tap") and the Journeys panel, or via agent ops.
Journeys are ordered (drag or ↑/↓ in the panel, `reorderJourneys`); "Arrange by journey" reflows the
canvas on screen only into one row per journey in that order.
Later: a click-through preview that plays a journey, and A2UI action export.

## Agent API

New mutation ops (`POST /api/scene/mutate`, `layr_mutate_scene`):

| op | payload |
| --- | --- |
| `addNode` | `screenId`, `parentId`, `node`, `index?` |
| `updateNode` | `screenId`, `nodeId`, `props` (`overrides` keyed as above) |
| `moveNode` | `screenId`, `nodeId`, `parentId`, `index` |
| `removeNode` | `screenId`, `nodeId` (removes subtree) |
| `replaceTree` | `screenId`, `root`, `nodes` (bulk create, e.g. a whole wireframe) |

Frame ops: `setOrientation` (`screenId`, `orientation`) and `setDevice` (`deviceId`,
`screenId?`; omitted = the whole active page). They reuse the canvas's own frame logic, so
chrome, safe areas and row spacing stay right. Screen / page ops are otherwise unchanged.

Read endpoints (and MCP tools), built in step 2:

- `GET /api/v1/catalog` (`layr_get_catalog`): components with machine-readable prop types
  (`PROPS` in `src/scene/tree/types.ts`; arrays are enums), layout and override keys, spacing,
  grids, icons, devices, design systems, fonts, lint rules. Extensions per design system: later.
- `GET /api/v1/lint` (`layr_lint`; `src/scene/tree/lint.ts`): checks each screen in every
  variant it renders in, after overrides. Rules: prop types and enums, off-scale spacing (with the
  nearest token), unknown props and icons, bad override keys, layout keys in the wrong parent,
  missing labels, empty containers, several primary buttons, TopBar/TabBar placement, content
  under 16px from the edge, full-width forms on web. Mutate responses include lint for the
  screens they touched, so agents fix as they go.
- `GET /api/v1/screens/:id/snapshot.png`: a rendered image, so the agent can look
  at what it made. Not built yet.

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
2. **Grid system + catalog/lint endpoints.** ✅ Device grids, column overlay, `/catalog`,
   `/lint`, MCP tools; plus frame ops, per-project theme and per-system type scales (the step 1
   findings).
   *Done when:* the same Tally screens render correctly on mobile portrait, mobile
   landscape and web via overrides only.
3. **Material Web adapter + theming.** Seed color, font, light/dark through the
   library's theming.
   *Done when:* the dropdown flips Tally between Wireframe and Material with no JSON
   change.
4. **Figma import.** 🚧 First version built: `layr import figma <url>`, `layr_import_figma`,
   `POST /api/import/figma`; converter in `src/import/figma/` (pure, unit-tested on a fixture);
   report in `.layr/projects/<id>/figma-import.json`. Export to Layr Figma plugin
   (`figma-plugin/`) plus an Import from Figma dialog, so no token is needed. Not yet validated
   on real files; image download and component-property mapping per kit are next.
   *Done when:* a Tally-sized Figma file built with auto layout and the Material 3 kit imports
   with every screen passing `/lint`, and the report lists only genuinely ambiguous nodes.
5. **Version pin + update check + preview.**
6. **Second real system (Fluent or shadcn)** to prove the adapter interface. Decide on Apple.
7. **v1 migration**, then remove the v1 renderer.
8. **Export**: A2UI JSON first (a near 1:1 mapping), then React and SwiftUI code.

## Findings from step 1 (Tally test)

The same tree rendered in Wireframe, Apple and Material, on mobile portrait, mobile landscape
and web, with zero coordinates. Gaps found, and how step 2 closed them:

- **No agent op for orientation / device.** Fixed: `setOrientation` / `setDevice` ops and MCP
  tools, sharing the canvas's frame logic (the canvas now uses the ops too).
- **Theme wasn't project-level.** Fixed: design system, primary color and font live in
  `project.json` (`theme`), set with `POST /api/projects/theme` / `layr_set_theme`. The old
  workspace file and browser `localStorage` values are migrated once.
- **Text roles used one size scale for every system.** Fixed: adapters own a type scale
  (`typography.scale`): Material 3 roles (title = headline medium 28/36 regular) and iOS
  Dynamic Type (title = title 1 28/34, emphasized). Wireframe keeps Layr's neutral scale.
- **Platform switch re-spaced rows** (fixed in step 1). Vertical spacing between rows can still
  overlap when frame heights change.
- **Content collapsed or clipped when it didn't fit** (found in step 2, landscape). Growing nodes
  could shrink to zero and centered content overflowed above the frame. Now content keeps its
  natural size, the screen is the scroll view (`safe` alignment, root ignores `scroll`), the
  canvas shows "↓ N px more", and a selected screen scrolls with the wheel.
- **Overrides could change a node's component** (found in step 2). `resolveNode` now ignores
  `id`, `component` and `children` in overrides, and lint reports them.

## Importing from Figma

Bring an existing Figma design into Layr once, then keep working in Layr. **One-way import, no
sync:** keeping two sources of truth in step is costly and would pull Layr toward cloning Figma.

Figma stores frames, vectors and absolute positions with styling baked in. Layr stores *what* is
on a screen. The import translates intent and drops styling:

| Figma | Layr | Quality |
|---|---|---|
| Pages | Pages | Exact |
| Top-level frames | Screens; frame size picks the device (390×844 → `iphone-14`, 1440 → `web-1440`) | Exact |
| Auto layout (direction, spacing, padding, alignment, fill) | `Stack` with `gap`/`padding` snapped to tokens, `align`/`justify`, `layout.grow` | Very good |
| Instances from the Material 3 / iOS kits | Matching catalog component; variant from component properties | Very good |
| Text | `Text`; role inferred from size and weight (same thresholds as v1 migration) | Good |
| Image fills, icons | `Image`, or `Icon` when the name matches a glyph | OK |
| Frames without auto layout, loose groups, illustrations | Guessed grouping or `Image` placeholder | Weak |
| Exact colors and fonts | Dropped; the dominant primary and font seed the project theme | Lossy by design |

**Pipeline**

1. **Fetch.** Either the **Export to Layr plugin** (`figma-plugin/`, runs in Figma with the
   user's session, writes the REST file shape; no token) or the Figma REST API
   (`GET /v1/files/:key`, `/nodes` for a single frame) with the user's own token from
   `FIGMA_TOKEN`, never written to `.layr/`. Sign-in with OAuth is tracked in issue #7. The plugin
   is also the only way to read Figma variables on every plan, which importing a design system's
   tokens will need.
2. **Convert.** Deterministic mapping per the table, producing one `replaceTree` per screen.
   Imported screens keep a `source: { figma: { fileKey, nodeId } }` reference for traceability.
3. **Report.** Every node that could not be classified, with its Figma node id and a guess.
4. **Agent cleanup.** The agent reads the report and fixes those nodes with tree ops
   ("these four rectangles and a label are a `Card` with a `ListItem`"). Judgment goes to the
   agent; mechanical mapping stays in code.
5. **Continue at either fidelity.** The tree is fidelity-agnostic, so an imported hi-fi file can
   be viewed as a sketch and back.

**Built (first version).** Code: `src/import/figma/` (`convert.ts` mapping, `scene.ts` pages and
screens, `url.ts` links). Also mapped: prototype links (`NAVIGATE`/`SWAP`, `BACK`) → tap actions;
status bar / home indicator layers dropped (Layr draws chrome); empty auto-layout frames →
`Spacer`; a large gap above a bottom CTA → growing `Spacer`; repeated equal rows → `Grid`; frames
that paint a rounded surface → `Card`; mostly-grey files → wireframe fidelity. Hand-placed files
(no auto layout, tested on a real 28-screen Material 3 file): a shape drawn *behind* content →
`Card` holding it (a coloured pill behind one label → `Button`); heading-only frames above rows of
screens → Layr pages named after them; rows of progress segments → one `ProgressBar`; small round
photos → `Avatar` (initials from the row's name); items splitting a row (Back | Next) share it;
connector arrows from an element to a frame → tap actions; brand colour judged by chroma so muted
primaries (M3 `#65558F`) count, and icon artwork barely votes. Known gaps: images
are placeholders (no download), absolutely positioned children are placed in the flow, component
property names differ per kit (only common variant words are read).

**Spike first.** Before building the converter, an agent connected to both Figma's own MCP
server and Layr's can do "read this frame → `replaceTree`" with instructions alone. That tells
us which mappings hold up in real files.

## Decisions

- **Apple: Layr-owned adapter.** There is no official web library, and community kits are a
  fidelity and maintenance risk. Real Apple fidelity comes from SwiftUI export (step 8).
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
