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

## Design systems

Pluggable adapters under `src/design-system/`. Built-ins: Material + Apple HIG. Respect the active primary color and font.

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

Never stretch a portrait stack edge-to-edge in landscape. Redesign:

| Pattern | Portrait | Landscape |
| --- | --- | --- |
| Auth / forms | Single column | Split: brand left (~40%), form right (~50%), or centered ≤400px |
| Onboarding | Image above, CTA bottom | Illustration left, copy + CTA right |
| Dashboards | Vertical sections | 2-column / side nav + content |
| Lists | Full-width rows | Readable width; avoid lines > ~600px |

Side margins ≥ 24–40px; column gaps ≥ 24px. Mutations accept `"slot": "elements" | "landscapeElements"`.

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

- `addScreen` / `updateScreen` / `removeScreen`
- `addElement` / `updateElement` / `removeElement` (optional `slot`, optional `platform`)
- `replaceScene`

Element add/remove fans out across project platforms. Layout updates stay on the active (or specified) `platform`; content updates sync. Orientation still uses `"slot": "elements" | "landscapeElements"` (mobile).

Send `X-Layr-Agent-Id: <your agentId>` when a controller lease is active.

## Comments

`GET/POST /api/v1/comments` — pins on screens/elements. Resolve with `POST /api/v1/comments/:id/resolve` after fixing. A command may include `commentId`.
