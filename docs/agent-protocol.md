# Layr Agent Protocol v1

Stable HTTP + SSE contract. **Source of truth** for agent control. MCP ([docs/mcp.md](./mcp.md)) and file bridges are thin adapters over this API.

Base URL: canvas Vite dev server (e.g. `http://localhost:5173`).

## Discovery

```http
GET /api/v1
```

Returns `protocolVersion` and resource list.

## Events (SSE)

```http
GET /api/v1/events
```

Event types: `hello`, `selection`, `command`, `controller`, `comment`, `scene`.

Each message:

```json
{ "type": "command", "at": "ISO-8601", "data": { } }
```

## Selection

```http
GET  /api/v1/selection
POST /api/v1/selection
```

Body: selection object or `{ "selection": … }` (`null` | screen | element).

## Commands

Queue of user intents (optional — most agents act directly from chat; adapters may still enqueue).

```http
GET  /api/v1/commands
GET  /api/v1/commands?status=pending
POST /api/v1/commands
```

Enqueue body:

```json
{
  "prompt": "Tighten spacing under the title",
  "selection": { "kind": "element", "screenId": "screen-1", "elementId": "s1-title" },
  "commentId": null
}
```

Claim / complete (requires active controller matching `agentId`):

```http
POST /api/v1/commands/claim
POST /api/v1/commands/:id/complete
POST /api/v1/commands/:id/fail
```

Header or body: `X-Layr-Agent-Id` / `"agentId"`.

Claim body may include `"commandId"`; omit to claim the oldest pending command.

## Controller (single lease)

Only one agent holds control at a time. Lease defaults to **60s**; heartbeat to renew.

```http
GET  /api/v1/controller
POST /api/v1/controller/acquire
POST /api/v1/controller/heartbeat
POST /api/v1/controller/release
```

Acquire:

```json
{
  "agentId": "claude-1",
  "name": "Claude",
  "capabilities": ["mutate", "comments"]
}
```

Release: same `agentId`, or `{ "force": true }` from the canvas UI (“Take back”).

Expired leases auto-clear on the next request.

## Comments

```http
GET  /api/v1/comments
POST /api/v1/comments
POST /api/v1/comments/:id/resolve
POST /api/v1/comments/:id/reopen
```

Create body:

```json
{
  "target": { "kind": "element", "screenId": "screen-1", "elementId": "s1-cta" },
  "body": "Make this primary and raise 8pt",
  "author": { "kind": "user" }
}
```

### Canvas feedback

Open **Feedback** (`C`), click an element or drag a rectangle on a default or state frame, then save the pin with a comment. **Send to agent** queues one command for the open pins in the active project. The reviewer can then ask the agent to check Layr.

```http
GET  /api/v1/feedback[?scope=all]
POST /api/v1/feedback
POST /api/v1/feedback/send
GET  /api/v1/feedback/:id/crop.png
```

Listing returns `{ projectId, batchId, items }`. The default shows open pins in the latest sent batch. `scope=all` includes unsent and resolved pins. Each item has a comment target plus a `feedback` anchor with `projectId`, `state`, `layout`, `fullLength`, `nodeIds` and a point or rectangle in frame pixels. `POST /api/v1/feedback` accepts `{ screenId, body, feedback, crop }`, with the annotated PNG in `crop` as base64. Sending takes `{ projectId }`, and the queued command records `feedbackBatch: { projectId, commentIds }`.

Resolve feedback with `{ "reply": "Updated the loading title." }` on the comment resolve route. Enable **Show resolved** in the Feedback panel to see resolved pins and replies or reopen a pin. Reopen through the API with an empty JSON object on the reopen route.

## Scene mutations

Unchanged host routes (active project):

```http
GET  /api/scene
POST /api/scene/mutate
PUT  /api/scene
GET  /api/scene/revision
```

`GET /api/scene` also returns headers `X-Active-Platform` and `X-Project-Platforms` (comma-separated). Project meta (`GET /api/projects`) includes `platforms` and `activePlatform`. Switch with `POST /api/projects/platform` `{ "activePlatform": "web" }`.

Scene documents include Figma-style **pages**: `pages`, `activePageId`, and per-screen `pageId`. `GET /api/scene` returns the full scene (all pages). The canvas shows only `activePageId`. Page ops via mutate: `addPage`, `updatePage`, `removePage`, `reorderPages`, `setActivePage`. Legacy scenes without pages are normalized on read to a single `Page 1`.

Mutations may include optional `platform` / `platforms`. The server defaults to the active project’s platform context. `addElement` / `removeElement` fan out structurally; layout props on `updateElement` apply to the active platform only; content props sync. `addScreen` attaches to `screen.pageId` or the scene’s `activePageId`.

When a controller lease is active, agent callers **must** send `X-Layr-Agent-Id` matching the holder. Browser UI mutations (no agent header) always allowed.

### Frames: orientation and device

Change a screen's frame with these ops, never by writing `width` / `height` / `orientation`
through `updateScreen` (that leaves status bar, home indicator and row spacing wrong):

```json
{ "op": "setOrientation", "screenId": "welcome", "orientation": "landscape" }
{ "op": "setDevice", "deviceId": "iphone-se", "screenId": "welcome" }
{ "op": "setDevice", "deviceId": "pixel-7" }
```

`setOrientation` is mobile only. `setDevice` without `screenId` resizes every screen on the
active page; the device must belong to the active platform. Neighbouring screens are reflowed.

### Flows: tap actions and journeys

```json
{ "op": "updateNode", "screenId": "welcome", "nodeId": "welcome/cta", "props": { "action": { "type": "navigate", "to": "pick-habits" } } }
{ "op": "addJourney", "journey": { "name": "First run", "steps": ["welcome", "pick-habits", "reminder"] } }
{ "op": "updateJourney", "journeyId": "first-run", "props": { "steps": ["welcome", "pick-habits"] } }
{ "op": "removeJourney", "journeyId": "first-run" }
{ "op": "reorderJourneys", "journeyIds": ["sign-in", "first-run", "log-a-habit"] }
```

`action` is `{ type: "navigate", to, transition? }` or `{ type: "back" }` and is the same on every layout.
`transition` is the intent (`push`, `modal`, `sheet`, `dialog`, `fade`, `none`; catalog `transitions`);
the device preview and share links play each platform's native version, chosen by the screen's device
(`motion` in the catalog lists each platform's tokens). Unset, a target with an open BottomSheet / Dialog
opens as a sheet / dialog and otherwise phones push and the web crossfades. Journeys
live in `scene.journeys` (`{ id, name, description?, steps }`); ids are slugged from the name.
Removing a screen removes it from journeys. Lint: `broken-link`, `self-link`, `journey-gap`.
`reorderJourneys` takes every journey id exactly once, like `reorderPages`. The order is the order of
the Journeys panel and of the canvas's **Arrange by journey** view: a display-only layout (stored
`x` / `y` don't change) with one row per journey, its steps left to right; a screen sits in its first
journey's row, later rows show a reference to it, and screens in no journey form a last row. Use it
instead of rewriting every screen's `x` / `y` to group a flow.

### Project components

Reusable trees built from catalog primitives, stored in `scene.components` and shared by every page.

```json
{ "op": "defineComponent", "component": {
  "name": "JobCard",
  "props": { "title": { "type": "string", "default": "Job" } },
  "variants": { "status": { "options": ["accepted", "paused"],
    "patches": { "paused": { "chip": { "text": "Paused", "tone": "paused" } } } } },
  "root": { "id": "root", "component": "Card", "children": [
    { "id": "title", "component": "Text", "role": "headline", "text": { "$prop": "title" } },
    { "id": "chip", "component": "Badge", "text": "Accepted" },
    { "id": "body", "component": "Slot" } ] } } }
{ "op": "addNode", "screenId": "home", "parentId": "home/list", "node":
  { "id": "home/job1", "component": "Instance", "of": "JobCard", "props": { "title": "Fix boiler" }, "variant": { "status": "paused" } } }
{ "op": "updateComponent", "name": "JobCard", "props": { "variants": { … } } }
{ "op": "removeComponent", "name": "JobCard", "detach": true }
{ "op": "detachInstance", "screenId": "home", "nodeId": "home/job1" }
```

- A node in the component reads a prop with `{ "$prop": "<name>" }` as a value. Prop types are the catalog's prop types.
- `patches[option][nodeId]` are partial props for that option; `hidden: true` drops a node.
- A `Slot` (`name`, default `content`) is where the instance's children go; a child picks a slot with `slot`.
- Instances are drawn and linted as their component's tree, so `updateComponent` changes them all.
  Instance overrides (`web`, `mobile:landscape`) may change `props` / `variant` per layout.
- `removeComponent` refuses while instances exist unless `detach: true`. A rename retargets instances.
- Lint: `unknown-instance`, `instance-prop`, `slot-misuse`; issues inside an instance are reported on the
  instance node as `Component›node: …`. The catalog lists `projectComponents` (props, variants, slots).

### Screen states

```json
{ "op": "setScreenState", "screenId": "jobs", "state": { "name": "loading", "description": "First load",
  "nodes": { "jobs/list": { "hidden": true }, "jobs/skeleton": { "hidden": false } } } }
{ "op": "removeScreenState", "screenId": "jobs", "name": "loading" }
```

States live in `screen.states` (`{ name, description?, nodes }`); `name` is lowercase-kebab and not
`default`. Patches are partial props (`layout` / `style` merge, `null` removes) on existing nodes; they
can't change `id`, `component` or `children`. Removing a node drops its patches. Lint runs on every state;
an issue in only some states lists them in `where` (`mobile · loading`).

Inputs also take `state: 'default' | 'disabled' | 'focused' | 'pressed' | 'error'` to preview a
component state.

Any node may set `style` (tokens only): `background` / `border` / `text` colour roles of the design system
or custom roles, `radius` (`none`, `chip`, `button`, `field`, `card`, `sheet`, `full`), `elevation` 0–3.
Raw colours are rejected by lint (`bad-style`). Hi-fi only.

Any node may set `hidden: true` (also in an override or a variant patch) to leave it out.

### Lint in mutate responses

`POST /api/scene/mutate` responds with `lint` (same shape as `GET /api/v1/lint`) for the screens
the call touched, so an agent sees mistakes immediately.

## Render

```http
GET /api/v1/screens/:screenId/render.png[?scale=1..3][&layout=…][&state=…][&fullLength=1]
GET /api/v1/render.png[?screens=a,b,c | ?journey=<journeyId>][&scale=1..3][&layout=…][&state=…][&fullLength=1]
```

Returns a PNG of the screen as the canvas draws it (design system, theme font, fidelity), without
editor chrome, at its real size times `scale` (default 2; iphone-14 at 2 is 780x1688). Several
screens are composited left to right on a light grey background with a 48px gap (the order given,
a journey's steps, or with no parameters every screen on the active page).

`layout` (`mobile`, `mobile:landscape`, `web`, `desktop`; a platform the project targets) renders that
layout instead of what the canvas shows: the canvas mounts the screens off-screen in that layout, with
their overrides applied, so it also works for screens on other pages. 400 for an invalid layout.

`state` renders a screen state (`loading`…; every listed screen must have it, 404 otherwise), or `all`
for each screen's default followed by each of its states. Off-screen too, like `layout`.

`fullLength=1` draws each screen at its full content height instead of cutting it off at the device
height: scroll regions (`Stack.scroll`) expand, and the top and bottom bars stay at the top and bottom of
the taller frame. Without it a render is always device height, whatever the canvas shows.

Screens are only drawn by the canvas, so the server asks an open canvas tab over the SSE stream
(`event: render`, `{ requestId, screenIds, scale, layout, items, fullLength }`). The tab replies with
`POST /api/v1/render/:requestId` (raw `image/png`, or `{ error }`); the first reply wins.
It never changes the user's page, platform, zoom or selection.

| Status | Meaning |
| --- | --- |
| 404 | unknown screen or journey (names the id) |
| 409 | screen is on another page (`setActivePage` first), or the request was already answered |
| 503 | no canvas open in a browser |
| 504 | the canvas did not answer within 15s |

## Assets

```http
GET    /api/v1/assets                 → { assets: [{ name, ref, url, type, size }] }
POST   /api/v1/assets?name=<file>     raw bytes: svg, png, jpg, webp, gif (10 MB)
GET    /api/v1/assets/<name>
DELETE /api/v1/assets/<name>
```

Stored in `.layr/projects/<id>/assets/` of the active project. Names are cleaned to `[a-z0-9._-]`
(`Boiler Photo.jpg` → `boiler-photo.jpg`); content must match the extension, and SVGs with scripts or
event handlers are rejected. Reference an asset as `asset:<name>` in `Image.src`, `Avatar.src`,
`PhotoTile.src`, or any icon prop (SVG only, drawn as a mask in the icon colour). Lint: `missing-asset`,
and `unknown-icon` for a non-SVG asset used as an icon. Dropping images on the canvas uploads them (and
sets them on the selected Image / Avatar / PhotoTile, or Icon for an SVG).

## Export

```http
GET /api/v1/export/review.html[?journey=<id> | ?pageId=<id> | ?screens=a,b][&state=…][&scale=1..3][&fullLength=1]
GET /api/v1/export/tokens?format=css|compose[&package=com.example.ui.theme][&prefix=layr][&raw=1]
```

The review export goes through the canvas like a render (SSE `render` event with `mode: "review"`; the tab
replies with JSON `{ screens: [{ id, name, width, height, png, hotspots }] }`) and returns one
self-contained HTML file: screens as images, nodes with tap actions as hotspots (navigate jumps to the
target if it's in the export, back goes back), a "Show tap targets" toggle and a print stylesheet
(one screen per page, for Save as PDF). Default: the active page. Timeout 90s.

The token export returns `{ format, designSystem, files: { name: text } }` (`raw=1` with css returns the
stylesheet itself): `tokens.css`, or `Color.kt`, `Type.kt`, `Shape.kt`, `Theme.kt` for Compose. Layr roles
map to Material 3 slots (display → displaySmall, title → headlineMedium, headline → titleLarge, body →
bodyLarge, label → labelLarge, caption → bodySmall); success, warning and custom roles go in
`ExtendedColors` (`MaterialTheme.extendedColors`). The modal scrim exports as `scrim` in the colour scheme
plus `ScrimAlpha` and `Dimens.scrimBlur` (CSS: `--layr-scrim-color`, `--layr-scrim-opacity`,
`--layr-scrim-blur`). Blur is optional on Android (API 31+, often off), so the colour must work alone.

## Share by link

```
GET    /api/v1/share          → { configured, service, share: { url, shareId, sharedAt, screens, title, scope, changed } | null }
POST   /api/v1/share          { journeyId?, pageId?, fullLength? (default true), scale? } → { url, screens, updated, ... }
DELETE /api/v1/share          stop sharing the active project (the link shows "not found")
POST   /api/v1/share/setup    { url, token } → writes ~/.layr/share.json
```

Publishes the review export (see Export) to a share service and returns a unique link,
`<service>/s/<id>`. Each project keeps one link: sharing again uploads a new version and the link shows it.
Without `journeyId` / `pageId` it keeps the link's scope (else the open page). `changed` is true when the
scene, theme, tokens or assets differ from what was published; the canvas's **Publish** button and
`layr publish` push them.
Needs the canvas open. The service is this repo's `api/` (Vercel Functions + a private Vercel Blob store):

| Service route | Purpose |
| --- | --- |
| `POST /api/share` | start a version (new link, or `shareId` + `editKey` for an existing one) |
| `PUT /api/share?id=&version=&file=` | upload `index.html` or a screen image (≤ 4.4 MB each) |
| `POST /api/share?id=&action=publish` | make that version live, delete older ones |
| `DELETE /api/share?id=` | take the link down |
| `GET /s/:id`, `/s/:id/:version/:file` | view (no sign-in) |

Publishing needs `Authorization: Bearer <LAYR_SHARE_TOKEN>` (set on the service); changing a link also
needs its `X-Layr-Edit-Key`, returned once when the link is created and kept in `.layr/state/shares.json`.
Viewers get the page in a CSP sandbox with `noindex`.

## Catalog and lint

```http
GET /api/v1/catalog
GET /api/v1/lint[?screenId=a&screenId=b | ?pageId=page-1]
```

The **catalog** lists components with machine-readable prop types (an array is an enum), layout
keys, override keys, spacing tokens, layout grids, icon names, devices, design systems, fonts
and lint rules. Read it once instead of guessing props.

**Lint** checks layout-tree screens in every variant they render in (mobile portrait, mobile
landscape, web, desktop) after applying overrides:

```json
{
  "issues": [
    { "screenId": "signin", "nodeId": "signin/form", "rule": "wide-form", "severity": "warning",
      "message": "2 form field(s) span the full web width; set layout.maxWidth (e.g. 400) on the form column",
      "where": ["web"] }
  ],
  "summary": { "screens": 1, "errors": 0, "warnings": 1, "info": 0 }
}
```

`where` is absent when the issue shows in every variant. Rules: `unknown-prop`, `prop-type`,
`bad-override`, `unknown-icon`, `layout-misuse`, `missing-label`, `empty-container`,
`multiple-primary`, `bar-placement`, `edge-inset`, `wide-form`, `uniform-span`, `broken-link`,
`self-link`, `journey-gap`, `legacy-screen`.


Accessibility rules use the active project's resolved tokens (design system, primary override, custom
tokens): `contrast` (error), `touch-target`, `small-text`, `missing-alt` (warnings). Tinted components
(Badge, status Chip, Banner) draw their text in the tone deepened toward `onSurface` (65%), and lint checks
that colour.
## Project settings

```http
GET  /api/projects                    # each project: platforms, activePlatform, fidelity, theme, review
POST /api/projects/platform  { "activePlatform": "web" }
POST /api/projects/fidelity  { "fidelity": "hifi" }
POST /api/projects/theme     { "designSystem": "apple", "primaryColor": "#3B82F6", "font": "inter" }
POST /api/projects/review    { "showStates": true, "fullLength": false }   # null resets a field
GET  /api/projects/tokens    # { tokens: <tokens.json or null>, resolved: <final DesignTokens> }
POST /api/projects/tokens    { "tokens": { "extends": "material", "color": { "primary": "#0B6E4F" } } }   # null deletes
```

All take an optional `projectId` (default: active). Theme fields are partial; `null` resets one
to the design system's default. The theme is stored in `project.json`, so every browser and
agent sees the same look.

`review` is how the canvas opens for whoever reviews the project: `showStates` (every screen state
beside its screen) and `fullLength` (scrolling screens at their full height). Both are on unless set
to `false`. Each browser can still toggle its own view (⇧S, ⇧L), which wins until the project default changes.

`designSystem: "custom"` renders through the project's `tokens.json` (`.layr/projects/<id>/tokens.json`),
deep-merged onto Material (or Apple with `"extends": "apple"`). Every key is optional; colours are `#RRGGBB`
and a fill without its `on-` pair gets a contrast-derived one. Invalid tokens return 400 with the failing
path (`color.primary: must be #RRGGBB`). The schema is in the catalog (`customTokens`).
Each `color.custom` role (e.g. `paused`) is usable as `tone` on `Text`, `Icon` and `Badge`; lint reports
`unknown-tone` for a tone that is neither built in nor a role of the active project's tokens.
`scrim: { color?, opacity?, blur? }` sets the scrim behind `BottomSheet` / `Dialog` (default: the base pack's,
black 32% for Material). A modal's own `scrim` prop picks `"strong"`, `"blur"`, `false` or a tuned
`{ color: <role>, opacity, blur }`; a raw colour there is a `bad-style` error.

(`GET/PUT /api/design-system` still work and map to `theme.designSystem`.)

## Preview on device

`GET /api/v1/preview/link[?screenId=]` → `{ lan, port, path, urls, hint }`. Open a URL on a phone on the
same Wi-Fi: `/preview?screen=<id>&t=<token>` draws that screen full screen at the phone's size (its own
status bar and home indicator, real safe areas), live as the scene changes. Tap actions navigate (browser
back works), rotating shows the `mobile:landscape` layout, `&state=<name>` opens a screen state, and a
long-press opens the screen, state and journey list. The canvas's **Device** button shows it as a QR code.

**Edge-to-edge screens** (`statusBarOverlay`) only reach the top of the phone when the preview is opened
from the **Home Screen** (Share → Add to Home Screen). In a Safari tab, Safari owns the status bar strip and
fills it with `theme-color`; the preview shows the tip "Add to Home Screen to see this screen edge to edge"
once. On the Home Screen, iOS fixes the status bar style for the whole session, when the web app is added and
launched, so it follows the screen the preview opens on (the one it was added from):

- That screen is edge to edge with `statusBarOverlay: "light"`: `black-translucent`. Every screen draws
  under the bar; edge-to-edge screens start at the top edge, the others keep the top inset filled with their
  background. iOS always draws **white** status bar text in this mode, so on light screens the time and
  battery are white on a light strip. That's a limit of the preview, not of the design.
- Any other screen: `default` (dark text). Screens sit below the bar as before; an edge-to-edge screen
  still starts at the top, under dark status bar text.

To check a light edge-to-edge screen, add it to the Home Screen from that screen; to check the rest, add
one of them. The server writes the tag into the `/preview` HTML (`src/preview/status-bar.ts`), and a
Safari tab keeps it on the current screen so Add to Home Screen picks the right one.

**Android:** Chrome can't put a web page under the status bar. An installed web app (`display: standalone`)
gets a system status bar tinted with `theme-color`, and `display: fullscreen` hides the bar instead, so
edge-to-edge screens show their content below the bar there, on a strip in the screen's background colour.

Needs `layr start --lan` (or `vite --host`); `lan: false` means the server only listens on this computer.
Requests from other machines need the token (from the link, then a cookie; kept in
`.layr/state/preview-token`), may only `GET`, and only reach `/api/scene`, `/api/projects`,
`/api/projects/tokens` and assets. Everything else answers 403 to them.

## Figma import

```http
POST /api/import/figma   { "url": "https://www.figma.com/design/<key>/…?node-id=1-2", "token": "…", "into": "new" | "active", "name"?: "…" }
POST /api/import/figma   { "file": <Export to Layr plugin JSON, or GET /v1/files/:key or /nodes JSON>, "into"?, "name"? }
GET  /api/import/figma/report
GET  /api/import/figma/plugin   → { "manifest": "<absolute path to figma-plugin/manifest.json>" }
```

`file` needs no token: the Export to Layr Figma plugin (`figma-plugin/`) writes the REST file shape
plus a `layr` block (`source`, `version`, `scope`, `fileKey?`). A body that has neither `document`
nor `nodes` is rejected. `token` falls back to the server's `FIGMA_TOKEN`. Responds with the new `projectId`, `pages`,
`screens`, detected `theme` and `fidelity`, `stats`, `issues` (notes to tidy: `inferred-layout`,
`unmatched-component`, `image-placeholder`, `icon`, `link`, `font`, `absolute`, `spacing`, `device`,
`skipped`) and a `lint` summary. The full report is saved as `.layr/projects/<id>/figma-import.json`.
Screens keep `source.figma { fileKey, nodeId }`.

## Legacy file bridge (Cursor)

Still synced for older loops:

| File | Role |
| --- | --- |
| `src/scene/selection.json` | Mirror of selection |
| `src/scene/pending-command.json` | Mirror of latest command status |
| `src/agent-protocol/state/*.json` | Protocol persistence |

Prefer `/api/v1/*` over reading these files when the server is up.

## Auth model

Dev-local trust for this computer: `agentId` is a soft identity for the lease. With `--lan`, other machines only get the read-only, token-gated device preview (see Preview on device). Do not expose the dev server publicly.
