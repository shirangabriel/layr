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
4. After building or changing a screen, render it, look, and refine: `layr_render_screen` / `layr_render_screens` (`GET /api/v1/screens/:id/render.png`). Needs the canvas open in a browser and the screen on the active page; pass `layout` (`web`, `mobile:landscape`…) to check another layout, `state` (`loading`, `all`) for screen states and `fullLength` to see all of a scrolling screen, without changing the user's view.
5. Heartbeat every ~30s while working; `POST /api/v1/controller/release` when idle.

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

Screens and their layout tree are shared by every platform; adding or removing a screen fans out to
all of them. Differences per platform or orientation go in node `overrides` (see the layout tree
section). Switch the canvas with `POST /api/projects/platform` `{ "activePlatform": "web" }`.

Do **not** stretch a mobile column edge-to-edge onto web/desktop — redesign (centered ≤400px column, or split brand/form).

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
- **Custom design system:** `designSystem: "custom"` renders through the project's `tokens.json`
  (colours, type scale, radii, elevation, component styles), deep-merged onto Material or Apple.
  Write it with `layr_set_tokens` / `POST /api/projects/tokens`, read the resolved values with
  `layr_get_tokens`; the schema is in the catalog (`customTokens`). Invalid tokens return the failing path.
  Custom roles in `color.custom` (e.g. per-status colours) are usable as `tone` on `Text`, `Icon` and `Badge`.

The screen JSON is identical in both fidelities, so never write wireframe-specific content.

## Screen chrome (required defaults)

Default mobile device: `iphone-14` (390×844). Presets: `src/scene/devices.ts`.

When **adding a mobile screen** (active platform mobile):

1. `"statusBar": true`
2. `"homeIndicator": true` (auto-hidden on home-button devices like iPhone SE)
3. `"deviceId"` (default `iphone-14`)

The layout tree fills the area between the two, so safe areas are automatic.

Web/desktop artboards: no status bar / home indicator.

Hide status bar / home indicator only when the user explicitly asks.

**Full-bleed headers** (a photo or colour running behind the status bar): set
`"statusBarOverlay": "light"` (or `"dark"`, the bar's text colour for what's behind it) with `updateScreen`.
The tree then starts at the top edge and the status bar draws over it; sheets and dialogs still keep clear
of it. Leave room for the bar above the header's content (a `Spacer` of `xl` as its first child). Never draw a fake status bar
(`9:41`, wifi, battery) in the tree: on a real phone (device preview) the phone draws its own.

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

Do the redesign with node `overrides` keyed `mobile:landscape` (see below), not a second tree.

## Screen content: layout tree (preferred)

Describe **what** is on a screen; Layr lays it out and styles it from the active design system.
Full design: [docs/architecture-v2.md](docs/architecture-v2.md). Catalog: `src/scene/tree/types.ts` (`CATALOG`).

- Beyond the basics the catalog has `BottomSheet` / `Dialog` (open over the screen with a scrim; put them
  last in the root; see **Modals and scrim** below), `Snackbar`, `Banner`, `Chip` (assist / filter / status), `FAB`, `OtpInput`, `Rating`,
  `Skeleton` (loading), `MapPreview`, `PhotoTile` and `Stepper`. Use them rather than faking one with Cards.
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
  needs scrolling usually wants its own layout via overrides. Children of a `scroll` Stack keep their
  size, and `scroll` wins over `layout.grow` (the region fills the space and scrolls).
- The canvas opens with **states side by side** (each screen's states inline to its right) and
  **full length** (frames grow to fit their content; a scroll Stack still fills short screens, so
  bottom bars stay at the bottom). Neighbours move out of the way on screen only. The project's
  defaults are set with `layr_set_review_view` (or the settings menu); reviewers toggle their own
  view with ⇧S / ⇧L or the toolbar.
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

## Modals and scrim

`BottomSheet` and `Dialog` cover the **whole frame**, status bar and home indicator included, as on a phone.
A sheet sits on the bottom edge and pads its content clear of the home indicator (the pill draws on top of
it, light or dark for the sheet's surface); a dialog stays centred clear of the device bars. Full length
works the same way: the sheet sits on the bottom of the full frame.

The scrim comes from the theme's `scrim` token (Material: black 32%, Apple: black 40%, no blur; set
`scrim: { color, opacity, blur }` in `tokens.json` for a custom design system). Per modal, `scrim` takes:

| Value | Look |
| --- | --- |
| `true` / `"default"` / unset | the theme scrim |
| `"strong"` | darker, for busy screens behind the modal |
| `"blur"` | theme colour plus a backdrop blur (frosted glass) |
| `{ "color": "<role>", "opacity": 0.4, "blur": 12 }` | tuned: a colour role (no raw hex), opacity 0–1, blur px 0–64 |
| `false` | none |

Blur behind windows is Android 12+ (API 31) and is often off on low-end devices or in battery saver, so the
scrim colour has to read as a modal on its own. The Compose token export emits `Scrim`, `ScrimAlpha` and
`Dimens.scrimBlur`.

## Flows and journeys

Connect screens the way a user moves through them:

- **Tap actions:** any node can carry `action`: `{ "type": "navigate", "to": "<screenId>" }` or
  `{ "type": "back" }`. Set it with `updateNode` (remove with `"action": null`). It's the same on
  every layout. Navigate actions draw as arrows on the canvas.
- **Transitions (native motion):** a navigate may name how it plays with `transition`: `push`
  (forward in a hierarchy), `modal` (a task that interrupts), `sheet` / `dialog` (the target's open
  BottomSheet / Dialog animates in over the same screen), `fade` (peer change) or `none`. Write the
  intent only; each platform plays its native version in the device preview and on share links (Play):
  iOS push with edge-swipe back and cards you drag down, Material shared axis with predictive back,
  web crossfades. Motion follows the screen's device (iPhone → iOS, Android → Material), not the
  design system. Leave `transition` unset unless the default is wrong: a target with an open sheet
  or dialog opens as one, otherwise phones push and the web crossfades. A back reverses however its
  screen arrived. Intents are in the catalog (`transitions`); see [docs/native-motion.md](docs/native-motion.md).
- **Journeys:** named, ordered paths through screens, which may cross pages, e.g.
  `{ "op": "addJourney", "journey": { "name": "First run", "steps": ["welcome", "pick-habits", "reminder"] } }`.
  Edit with `updateJourney { journeyId, props: { name?, steps?, description? } }`, delete with `removeJourney`.
- Reorder with `reorderJourneys { journeyIds }` (every id once). The order drives the Journeys panel and
  the canvas's **Arrange by journey** view (one row per journey, display only), so don't rewrite
  screen `x` / `y` to group a flow.
- The canvas's arrows toggle (⇧F) is a **flow view**: screens are laid out left to right in journey order with
  right-angled arrows. It's display only and goes away when toggled off, so never copy its positions into `x` / `y`.
- When you build a flow from the docs, add the journey **and** the actions that connect its steps.
  Lint reports `journey-gap` (a step nothing navigates from), `broken-link` and `self-link`.

```json
[
  { "op": "updateNode", "screenId": "welcome", "nodeId": "welcome/cta", "props": { "action": { "type": "navigate", "to": "pick-habits" } } },
  { "op": "updateNode", "screenId": "pick-habits", "nodeId": "pick-habits/add", "props": { "action": { "type": "navigate", "to": "new-habit", "transition": "modal" } } },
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

## Style overrides (tokens only)

For emphasis (a highlighted card, a warning block) set `style` on any node, using tokens only:
`{ "background": "primaryContainer", "border": "error", "text": "onSurface", "radius": "card", "elevation": 1 }`.
Colours are roles of the design system (`primaryContainer`, `secondaryContainer`, `surfaceContainerHigh`,
`errorContainer`, … or a custom role); `text` defaults to the background's on- colour. Radius:
`none`, `chip`, `button`, `field`, `card`, `sheet`, `full`; elevation 0–3. Raw hex is a `bad-style` error.
It is hi-fi only (wireframes stay neutral) and can be overridden per layout. Prefer a component prop
(`surface`, `tone`, `variant`) when one exists.

## States (no duplicate screens)

- **Screen states**: `setScreenState { screenId, state: { name, description?, nodes: { <nodeId>: props } } }`
  patches the tree for `loading`, `empty`, `error`, `submitting`… Nodes that only exist in a state live
  in the tree with `hidden: true` and the state sets `hidden: false`. Remove with `removeScreenState`.
  The canvas shows a state switcher under the screen and a side-by-side view; render one with
  `layr_render_screen { state: "loading" }` or all of them with `state: "all"`. Lint checks every state.
- **Component states**: inputs take `state: 'default' | 'disabled' | 'focused' | 'pressed' | 'error'`
  to preview an interaction state (in a screen state, a variant patch or directly).

Design the states of every data-driven screen (at least loading, empty and error) before calling it done.

## Project components

Build repeated UI once as a **project component** (`JobCard`, `StatusChip`, `OtpInput`), then place
`Instance` nodes. Editing the component updates every instance, so prefer this over copying a subtree.

- `defineComponent { component: { name, description?, props?, variants?, root } }`: `root` is a node with
  inline children, as in `replaceTree`. Nodes read props with `{ "$prop": "title" }`.
- Variants: `{ status: { options: [...], patches: { paused: { "<nodeId>": { tone: "paused" } } } } }`;
  `hidden: true` in a patch removes a node for that option.
- Slots: a `Slot` node (`name`, default `content`) in the tree; instance children fill it (`slot` picks one).
- Place: `{ "component": "Instance", "of": "JobCard", "props": { "title": "Fix boiler" }, "variant": { "status": "paused" } }`.
  The instance's `layout`, `style`, `action` and `hidden` apply to the component's root.
- Edit with `updateComponent { name, props }`, remove with `removeComponent { name, detach? }`, or
  `detachInstance { screenId, nodeId }` for a one-off. The catalog lists `projectComponents`.

## Icons

Use glyph names from the catalog (`ICON_NAMES` in `src/icons/glyphs.ts`); prefer them over emoji.
`{ "id": "signin/eye", "component": "Icon", "name": "eye", "size": "md", "tone": "muted" }`, or the
`icon` / `leadingIcon` / `trailingIcon` props of `IconButton`, `TextField`, `ListItem`… Don't invent
names (lint flags unknown ones); extend `glyphs.ts` if one is missing.

## Assets

Upload SVG icons, illustrations and sample photos with `layr_upload_asset { path }` (or drop images on the
canvas), list them with `layr_list_assets`, and reference them as `asset:<name>`:
`Image.src` / `Avatar.src` / `PhotoTile.src` for pictures, and any icon prop (`Icon.name`, `Button.icon`,
`ListItem.leading`…) for a monochrome SVG glyph, which takes the tone colour like built-in icons. Lint
reports `missing-asset`. Prefer a built-in glyph when one fits.

## Spacing

Spacing comes from the `gap` / `padding` tokens, so it's on the 8pt rhythm by construction:
`lg` (24) for screen padding, `sm` (8) between a label and its field or a title and its subtitle,
`md`–`lg` between groups. Keep padding even on both sides.

## Accessibility lint

Lint checks every screen against the project's real tokens (theme, primary, tokens.json):
`contrast` (WCAG AA: text 4.5:1, large text 3:1, icons 3:1), `touch-target` (mobile: Apple 44pt drawn;
Material 48dp, which pads controls drawn at 32px or more), `small-text` (body under 14px, anything under
11px in the type scale), `missing-alt` (images and photo tiles), and `missing-label` (icon-only buttons).
Fix contrast in the tokens (a darker custom role, a different primary) rather than per screen, since the
app will use the same colours.

## Preview on a real device

`layr_preview_link { screenId? }` returns a URL that opens the screen full screen on a phone on the same
Wi-Fi: real size and safe areas, live edits, tap actions, landscape on rotate. The canvas's **Device**
button shows it as a QR code. It needs `layr start --lan`; if `lan` is false, tell the user to restart with
it. Offer it when the user wants to check readability, touch targets or thumb reach for real.

## Share by link

`layr_share` (`POST /api/v1/share`, CLI `layr share`, canvas **Share** button) publishes the active page
(or one journey) to the Layr share service and returns a unique link (`<service>/s/<id>`), like Figma's
Share: anyone with the link can view the screens and click through tap actions, without Layr. Sharing
again updates the same link and keeps its scope (page or journey) unless you pass one; the canvas's
**Publish** button (CLI `layr publish`) does that in one click. `action: "status"` reads it, including
`changed` (edits not on the link yet); `"stop"` takes it down. Screens are full length
by default. Needs the canvas open and sharing set up once per machine (`layr share setup --url --token`,
stored in `~/.layr/share.json`); the link's edit key stays in `.layr/state/shares.json`. **Ask the user
before sharing**: it puts their designs on a public URL.

## Export for review and handover

- **Review**: `layr_export_review { journeyId | pageId | screenIds, outFile }` (`GET /api/v1/export/review.html`)
  writes one self-contained HTML file: every screen as an image, tap actions as clickable hotspots, and a
  print stylesheet (Print → Save as PDF gives one screen per page). Needs the canvas open.
- **Tokens**: `layr_export_tokens { format: "css" | "compose", package?, outDir? }`
  (`GET /api/v1/export/tokens`): CSS custom properties, or a Jetpack Compose theme (`Color.kt` with a
  Material 3 `lightColorScheme` (with `scrim`) plus `ExtendedColors` for status and custom roles, `ScrimAlpha`,
  `Type.kt`, `Shape.kt` (`Dimens.scrimBlur`), `Theme.kt`). Same resolved theme as the canvas.

## Visual craft

- One clear primary CTA; secondary quieter
- Title → supporting → inputs → primary action
- Match Material vs Apple via the active pack — scene JSON stays semantic

## Mutation ops (`POST /api/scene/mutate`)

- `addScreen` / `updateScreen` / `removeScreen` (`addScreen` uses `screen.pageId` or `activePageId`;
  without `x` / `y` the screen goes after the last screen on its page, in that row)
- `addPage` / `updatePage` / `removePage` / `reorderPages` / `setActivePage`
- `setOrientation` `{ screenId, orientation }` / `setDevice` `{ deviceId, screenId? }`
- `addJourney` / `updateJourney` / `removeJourney` / `reorderJourneys` (node tap actions go through `updateNode`)
- `replaceTree` / `addNode` / `updateNode` / `moveNode` / `removeNode` (layout tree)
- `defineComponent` / `updateComponent` / `removeComponent` / `detachInstance` (project components)
- `setScreenState` / `removeScreenState` (screen states)
- `replaceScene`

`removePage` deletes that page’s screens and refuses to remove the last page.

Older screens without a tree use absolute `elements` (`addElement` / `updateElement` /
`removeElement`, with `slot: "elements" | "landscapeElements"`). Don't create new ones; when asked to
edit one, prefer rebuilding it with `replaceTree`. Coordinates and spacing math for those:
[docs/spacing.md](docs/spacing.md).

Send `X-Layr-Agent-Id: <your agentId>` when a controller lease is active.

## Comments

`GET/POST /api/v1/comments` — pins on screens/elements. Resolve with `POST /api/v1/comments/:id/resolve` after fixing. A command may include `commentId`.

When asked to **check Layr**, use `layr_list_feedback` (`GET /api/v1/feedback`) to read the active project's latest sent batch. Open each annotated crop with `layr_get_feedback_crop` (`GET /api/v1/feedback/:id/crop.png`). Use the recorded screen, state, layout and node IDs to make and verify the edits. Resolve each pin with `layr_resolve_comment { commentId, reply }` or `POST /api/v1/comments/:id/resolve` with `{ "reply": "…" }`.
