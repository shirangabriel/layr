# Layr MCP server

Thin [Model Context Protocol](https://modelcontextprotocol.io) adapter over [Agent Protocol v1](./agent-protocol.md). No second brain — every tool is an HTTP call to the running canvas.

## Prerequisites

1. In the **product** project: `layr start` (writes `.layr/runtime.json`)
2. Node 20+

See [workspace.md](./workspace.md) for ProjectA / ProjectB.

## Run

```bash
# cwd must be the same project that ran `layr start`
layr mcp
```

URL resolution:

| Priority | Source |
| --- | --- |
| 1 | `LAYR_URL` |
| 2 | `.layr/runtime.json` (from `layr start`) |
| 3 | `http://localhost:5173` |

Other env (optional):

| Variable | Default | Meaning |
| --- | --- | --- |
| `LAYR_AGENT_ID` | `layr-mcp-<pid>` | Lease identity |
| `LAYR_AGENT_NAME` | `Layr MCP` | Display name in the UI chip |

## Cursor (inside ProjectA)

```json
{
  "mcpServers": {
    "layr": {
      "command": "layr",
      "args": ["mcp"],
      "env": {
        "LAYR_AGENT_ID": "cursor-mcp",
        "LAYR_AGENT_NAME": "Cursor"
      }
    }
  }
}
```

Do **not** hardcode `LAYR_URL` unless you need an override — MCP should follow `runtime.json` so ProjectA and ProjectB stay independent.

Restart Cursor MCP after changing this file. Keep `layr start` running in that project.

## Claude Code / other hosts

Point the host at the same command:

```bash
npm run mcp
```

(or `npx tsx mcp/server.ts` from the repo root), with the env vars above.

## Tools

| Tool | Protocol |
| --- | --- |
| `layr_acquire_controller` | `POST /api/v1/controller/acquire` (+ auto heartbeat) |
| `layr_heartbeat_controller` | `POST /api/v1/controller/heartbeat` |
| `layr_release_controller` | `POST /api/v1/controller/release` |
| `layr_get_controller` | `GET /api/v1/controller` |
| `layr_get_selection` / `layr_set_selection` | `/api/v1/selection` |
| `layr_get_scene` | `GET /api/scene` |
| `layr_list_commands` | `GET /api/v1/commands` |
| `layr_claim_command` | `POST /api/v1/commands/claim` |
| `layr_complete_command` / `layr_fail_command` | complete / fail |
| `layr_mutate_scene` | `POST /api/scene/mutate` (response includes `lint` for touched screens) |
| `layr_get_catalog` | `GET /api/v1/catalog` |
| `layr_lint` | `GET /api/v1/lint` |
| `layr_render_screen` / `layr_render_screens` | `GET /api/v1/screens/:id/render.png`, `GET /api/v1/render.png`: PNG image content; `screenIds` or `journeyId` for several, `scale` 1-3 (default 1), `layout` (`web`, `mobile:landscape`…) for another layout, `state` (`loading`, `all`) for screen states, `fullLength` for the whole height of scrolling screens |
| `layr_upload_asset` / `layr_list_assets` | `POST /api/v1/assets?name=` (reads a local file), `GET /api/v1/assets` |
| `layr_share` | `POST /api/v1/share`: publish the active page or a journey to a unique link (`action`: publish, status, stop) |
| `layr_export_review` | `GET /api/v1/export/review.html`: writes `outFile` (journeyId, pageId or screenIds; state; fullLength; scale) |
| `layr_preview_link` | `GET /api/v1/preview/link`: URL to preview a screen on a phone (needs `layr start --lan`) |
| `layr_export_tokens` | `GET /api/v1/export/tokens`: `format` css or compose, `package`, `outDir` to write the files |
| `layr_get_project` | active project from `GET /api/projects` |
| `layr_set_fidelity` | `POST /api/projects/fidelity` |
| `layr_set_theme` | `POST /api/projects/theme` |
| `layr_set_review_view` | `POST /api/projects/review`: how the canvas opens for reviewers (`showStates`, `fullLength`; default on) |
| `layr_get_tokens` | `GET /api/projects/tokens` |
| `layr_set_tokens` | `POST /api/projects/tokens` |
| `layr_set_platform` | `POST /api/projects/platform` |
| `layr_set_orientation` | mutate `setOrientation` |
| `layr_set_device` | mutate `setDevice` |
| `layr_import_figma` | `POST /api/import/figma`: `file` (path to a plugin export, no token) or `url` (needs `FIGMA_TOKEN` in the MCP server env) |
| `layr_get_import_report` | `GET /api/import/figma/report` |
| `layr_list_comments` / `layr_add_comment` / `layr_resolve_comment` | `/api/v1/comments` |
| `layr_list_feedback` / `layr_get_feedback_crop` | List open pins in the active project's latest sent batch and view an annotated PNG. After fixing a pin, call `layr_resolve_comment` with its `commentId` and a short `reply`. |

## Suggested agent loop

Chat-driven (no canvas command box):

1. `layr_acquire_controller`
2. `layr_get_catalog` once; `layr_get_selection` / `layr_get_scene` as needed
3. `layr_mutate_scene` … and fix what its `lint` reports
4. `layr_render_screen` to look at what you built, then refine
5. `layr_lint` before saying you're done
6. `layr_release_controller` when idle

`layr_claim_command` / complete are optional (for queue adapters only).

Scene responses are projected to the project’s `activePlatform` (see `X-Active-Platform`). Structural add/remove fans out across `platforms`; redesign web/desktop layouts rather than stretching mobile. Scenes also have Figma-style **pages** (`pages`, `activePageId`, `screen.pageId`): `get_scene` returns all pages; the canvas shows the active page only. Page ops: `addPage`, `updatePage`, `removePage`, `reorderPages`, `setActivePage`. Design rules: [`AGENTS.md`](../AGENTS.md).
