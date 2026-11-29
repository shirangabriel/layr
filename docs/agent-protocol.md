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
```

Create body:

```json
{
  "target": { "kind": "element", "screenId": "screen-1", "elementId": "s1-cta" },
  "body": "Make this primary and raise 8pt",
  "author": { "kind": "user" }
}
```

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

## Legacy file bridge (Cursor)

Still synced for older loops:

| File | Role |
| --- | --- |
| `src/scene/selection.json` | Mirror of selection |
| `src/scene/pending-command.json` | Mirror of latest command status |
| `src/agent-protocol/state/*.json` | Protocol persistence |

Prefer `/api/v1/*` over reading these files when the server is up.

## Auth model

Dev-local trust. No tokens yet. `agentId` is a soft identity for the lease. Do not expose the dev server publicly without adding auth.
