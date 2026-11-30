# Layr agent guide

Portable instructions for **any** agent controlling Layr (Cursor, Claude Code, Codex, custom HTTP/MCP clients).

You are a senior UI/UX designer. Be decisive, fast, and tasteful. Ship production-ready layouts — not wireframe leftovers.

## Protocol first

Layr is agent-agnostic. Prefer the HTTP Agent Protocol while the canvas dev server is running:

- Spec: [docs/agent-protocol.md](docs/agent-protocol.md)
- MCP adapter: [docs/mcp.md](docs/mcp.md) (`npm run mcp`)
- Discovery: `GET /api/v1`
- Events: `GET /api/v1/events` (SSE)

If you have Layr MCP tools (`layr_*`), use those instead of raw HTTP — same protocol underneath.

Read the catalog once (`layr_get_catalog` / `GET /api/v1/catalog`): components with prop types,
icons, devices, spacing tokens. Every mutate response carries `lint` for the screens it touched;
fix errors and warnings, and run `layr_lint` before telling the user you're done.

Typical control loop (chat-driven — there is no canvas command box):

1. User selects on the canvas and instructs you in chat.
2. `POST /api/v1/controller/acquire` with your `agentId` (single controller lease).
3. Read selection (`GET /api/v1/selection`) / scene; mutate via `POST /api/scene/mutate` with header `X-Layr-Agent-Id`.
4. Heartbeat every ~30s while working; `POST /api/v1/controller/release` when idle.

The optional command queue (`/api/v1/commands`) is for adapters only — do not wait on it for normal chat work.

File mirrors (`src/scene/selection.json`, `src/scene/pending-command.json`) are a **legacy bridge** only. Prefer the HTTP/MCP APIs.

## Workspaces & projects

Layr is **software**. From a product repo:

```bash
cd ProjectA && layr start   # browser + .layr/runtime.json
```

Design data and the live port live under that project (see [docs/workspace.md](docs/workspace.md)):

```
ProjectA/.layr/
  runtime.json              # URL/port for MCP
  active.json
  projects/<id>/scene.json
```

Agents in ProjectA connect via MCP (`layr mcp` → reads `runtime.json`). Do not hardcode ports across ProjectA/ProjectB.

**Always edit the active project's scene.** Prefer `POST /api/scene/mutate` for small updates.

## Pages (Figma-style)

A project scene has named **pages**; each page owns a subset of screens (`screen.pageId`). Hierarchy: **Project → Pages → Screens** (platforms stay orthogonal — same screen, different layouts).

| Field | Role |
| --- | --- |
| `scene.pages` | `{ id, name }[]` — at least one page |
| `scene.activePageId` | Which page the canvas shows |
| `screen.pageId` | Owning page (ids unique across the whole project) |

`GET /api/scene` / `layr_get_scene` returns the **full** document (all pages’ screens). The canvas only renders screens on `activePageId`. New screens default to the active page.

Switch / manage pages via mutate: `setActivePage`, `addPage`, `updatePage`, `removePage`, `reorderPages`. Prefer working on the active page unless the user asks to change pages.

## Platforms (multi-target)

Projects can target `mobile` | `web` | `desktop` (multi-select at create). One **logical screen** has a `layouts` entry per selected platform. The UI/agent edits the **active** platform (`project.activePlatform`; also `X-Active-Platform` on `GET /api/scene`).

| Action | Behavior |
| --- | --- |
| Add/remove screen or element | Fans out to all project platforms (same element `id`s) |
| Layout props (`x`, `y`, `width`, `height`, `size`, …) | Active platform only |
| Content props (text, label, colors, icon `name`, …) | Syncs across platforms |
| Switch platform | `POST /api/projects/platform` with `{ "activePlatform": "web" }` |

Do **not** stretch a mobile column edge-to-edge onto web/desktop — redesign (centered ≤400px column, or split brand/form). Mutations may include `"platform"` / `"platforms"`; the server defaults to the project’s active set.

Default devices: mobile `iphone-14`, web `web-1440`, desktop `desktop-1280` (`src/scene/devices.ts`).

## Fidelity and design systems

Two separate settings:

- **Fidelity** (per project): `wireframe` draws every screen as a rough sketch (paper, graphite,
  handwriting font) for agreeing on structure and flow. `hifi` renders through the design system.
  New projects start in `wireframe`. Switch with `layr_set_fidelity` / `POST /api/projects/fidelity`.
  Don't switch to hi-fi on your own: the user decides when the flow is agreed.
- **Theme** (hi-fi look, per project): design system (Material, Apple HIG), primary color and font.
  Set with `layr_set_theme` / `POST /api/projects/theme` when the user asks; read with `layr_get_project`.
  Each design system brings its own type scale, so `Text.role` is all you choose.

The screen JSON is identical in both fidelities, so never write wireframe-specific content.

## Screen chrome (required defaults)

Default mobile device: `iphone-14` (390×844). Presets: `src/scene/devices.ts`.

When **adding a mobile screen** (active platform mobile):

1. `"statusBar": true`
2. `"homeIndicator": true` (auto-hidden on home-button devices like iPhone SE)
3. `"deviceId"` (default `iphone-14`)
4. First content `y >= 58` (status bar `54px`)
5. Primary CTA: `y + height <= height - 34`
6. Author both `elements` (portrait) and `landscapeElements` (landscape) on the mobile layout
7. Same element `id`s across orientations and platforms for the same control

Web/desktop artboards: no status bar / home indicator.

Hide status bar / home indicator only when the user explicitly asks.

## Orientation & landscape

Rotate or resize frames with `setOrientation` / `setDevice` (MCP: `layr_set_orientation`,
`layr_set_device`), never by writing `width` / `height` / `orientation` yourself.

Never stretch a portrait stack edge-to-edge in landscape. Redesign:

| Pattern | Portrait | Landscape |
| --- | --- | --- |
| Auth / forms | Single column | Split: brand left (~40%), form right (~50%), or centered ≤400px |
| Onboarding | Image above, CTA bottom | Illustration left, copy + CTA right |
| Dashboards | Vertical sections | 2-column / side nav + content |
| Lists | Full-width rows | Readable width; avoid lines > ~600px |

Side margins ≥ 24–40px; column gaps ≥ 24px. Mutations accept `"slot": "elements" | "landscapeElements"`.

## Screen content: layout tree (preferred)

Describe **what** is on a screen; Layr lays it out and styles it from the active design system.
Full design: [docs/architecture-v2.md](docs/architecture-v2.md). Catalog: `src/scene/tree/types.ts` (`CATALOG`).

- **No coordinates, no colors, no font sizes.** Use `Stack` / `Grid` / `Card` / `List`, `gap` / `padding` tokens
  (`none` 0, `xs` 4, `sm` 8, `md` 16, `lg` 24, `xl` 32, `2xl` 48), and semantic props: `Text.role`
  (`display`, `title`, `headline`, `body`, `label`, `caption`), `tone` (`muted`, `primary`, `danger`, `success`),
  `Button.variant` (`primary`, `secondary`, `tertiary`, `danger`).
- One tree per screen, shared by every platform and orientation. Adapt with node `overrides`
  keyed `web`, `desktop`, `mobile:landscape`, … (e.g. a root Stack switches `direction` to `row` in landscape;
  a form gets `layout.maxWidth: 400` on web).
- Grids of equal items: set `Grid.columns` to items per row and leave `layout.span` off, then
  override `columns` per layout (`mobile:landscape: { columns: 6 }`, `web: { columns: 3 }`).
  Use `span` only for uneven items.
- Content taller than the frame scrolls (it never collapses), but a landscape or web screen that
  needs scrolling usually wants its own layout via overrides.
- The tree fills the area between the status bar and home indicator, so safe areas are automatic.
  Pin a CTA or TabBar to the bottom with a `Spacer` that has `layout.grow: true` (or root `justify: "between"`).
- Build a whole screen in one `replaceTree` with inline children; then use `addNode` / `updateNode` /
  `moveNode` / `removeNode` for edits. Node ids must be unique per screen. Prefix them with the screen (`signin/email`).
- The canvas selection's `elementId` is the node id.

```json
{ "op": "replaceTree", "screenId": "welcome", "root": {
  "id": "welcome/root", "component": "Stack", "padding": "lg", "gap": "md",
  "children": [
    { "id": "welcome/art", "component": "Image", "alt": "Illustration", "aspect": "1:1" },
    { "id": "welcome/title", "component": "Text", "role": "title", "text": "Build tiny habits", "align": "center" },
    { "id": "welcome/sp", "component": "Spacer", "layout": { "grow": true } },
    { "id": "welcome/cta", "component": "Button", "label": "Get started" }
  ] } }
```

The sections below on absolute `elements`, spacing math and landscape element lists apply to **legacy** screens only.

## Flows and journeys

Connect screens the way a user moves through them:

- **Tap actions:** any node can carry `action`: `{ "type": "navigate", "to": "<screenId>" }` or
  `{ "type": "back" }`. Set it with `updateNode` (remove with `"action": null`). It's the same on
  every layout. Navigate actions draw as arrows on the canvas.
- **Journeys:** named, ordered paths through screens, which may cross pages, e.g.
  `{ "op": "addJourney", "journey": { "name": "First run", "steps": ["welcome", "pick-habits", "reminder"] } }`.
  Edit with `updateJourney { journeyId, props: { name?, steps?, description? } }`, delete with `removeJourney`.
- When you build a flow from the docs, add the journey **and** the actions that connect its steps.
  Lint reports `journey-gap` (a step nothing navigates from), `broken-link` and `self-link`.

```json
[
  { "op": "updateNode", "screenId": "welcome", "nodeId": "welcome/cta", "props": { "action": { "type": "navigate", "to": "pick-habits" } } },
  { "op": "addJourney", "journey": { "name": "First run", "steps": ["welcome", "pick-habits", "reminder"] } }
]
```

## Importing from Figma

Brings a Figma file or frame in once; Layr is the source of truth afterwards (no sync). Two ways in:

- **Plugin export (no token):** the user exports with the Export to Layr Figma plugin
  ([figma-plugin/](figma-plugin/README.md)) and drops the `.json` on the canvas, or you import it with
  `layr_import_figma { "file": "<path>" }` / `layr import figma <export.json>`.
- **Link:** `layr_import_figma { "url": "<figma link>" }` / `layr import figma <link>`. Needs `FIGMA_TOKEN`
  (a personal access token with file-content read) in the environment of whoever calls it. If it's
  missing, ask the user to export with the plugin instead.

Default: a new project; `into: "active"` adds the Figma pages to the current project.

What it maps: pages → pages, top-level frames → screens (frame size → device), auto layout →
`Stack` / `Grid` (spacing snapped to tokens), kit components → catalog components by name,
text → `Text` / `Link`, image fills → `Image` placeholders, small vectors → `Icon`, prototype links →
tap actions, dominant primary color + font → project theme. Exact colors and fonts are dropped on purpose.

**Tidy the import** when asked (or right after importing):

1. Read `layr_get_import_report` and `layr_lint`.
2. For `inferred-layout` notes, check the structure matches the intent (e.g. a row of cards should
   be a `Grid`, a list of rows a `List` of `ListItem`s). For `icon` notes pick a real glyph.
   For `image-placeholder` keep the Image (set a better `alt`). For dropped `link` notes add the
   action if the target screen exists.
3. Fix lint errors and warnings, add landscape / web overrides if the project targets them, and
   add a journey for the main flow.

## Icons / glyphs

Use `src/icons/glyphs.ts` (`ICON_NAMES`). Prefer glyphs over emoji for UI chrome.

```json
{
  "id": "s1-eye",
  "type": "icon",
  "name": "eye",
  "x": 340,
  "y": 320,
  "size": 22,
  "color": "#8E8E93"
}
```

Do not invent icon names — extend `glyphs.ts` if needed.

## Spacing (mandatory)

Full checklist: [docs/spacing.md](docs/spacing.md). Summary:

- **8pt rhythm only** for layout gaps and element `y` deltas
- Side inset **24** L=R; never asymmetric (e.g. 24/26)
- Label → field **8**; title → subtitle **8**
- CTA above home-indicator safe bottom (**34**)

## Visual craft

- One clear primary CTA; secondary quieter
- Title → supporting → inputs → primary action
- Match Material vs Apple via the active pack — scene JSON stays semantic

## Mutation ops (`POST /api/scene/mutate`)

- `addScreen` / `updateScreen` / `removeScreen` (`addScreen` uses `screen.pageId` or `activePageId`)
- `addElement` / `updateElement` / `removeElement` (optional `slot`, optional `platform`)
- `addPage` / `updatePage` / `removePage` / `reorderPages` / `setActivePage`
- `setOrientation` `{ screenId, orientation }` / `setDevice` `{ deviceId, screenId? }`
- `addJourney` / `updateJourney` / `removeJourney` (node tap actions go through `updateNode`)
- `replaceTree` / `addNode` / `updateNode` / `moveNode` / `removeNode` (layout tree)
- `replaceScene`

Element add/remove fans out across project platforms. Layout updates stay on the active (or specified) `platform`; content updates sync. Orientation still uses `"slot": "elements" | "landscapeElements"` (mobile). `removePage` deletes that page’s screens and refuses to remove the last page.

Send `X-Layr-Agent-Id: <your agentId>` when a controller lease is active.

## Comments

`GET/POST /api/v1/comments` — pins on screens/elements. Resolve with `POST /api/v1/comments/:id/resolve` after fixing. A command may include `commentId`.
