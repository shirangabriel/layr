# Layr

Agent-driven UI/UX design canvas for mobile, web, and desktop.

Layr is a Figma-like infinite canvas where you describe screens in plain language and an agent designs them — with real device chrome, design systems, and 8pt spacing discipline.

## Features

- Multi-project canvas with rename, duplicate, and delete
- Multi-platform projects (Mobile / Web / Desktop) with a platform switcher and synced structure
- Pluggable design systems (Apple HIG + Material)
- iOS / Android / web / desktop presets, status bars, and home indicators
- Portrait + landscape layouts (mobile)
- Option-key inspect mode (Figma-style spacing guides)
- Trackpad pan / pinch zoom
- Curated outline icon/glyph set (`type: "icon"`) for nav, actions, and field affordances
- Agent Protocol v1 (HTTP + SSE) with single-controller lease — any agent can plug in
- MCP server (`npm run mcp`) — thin tool adapter over the protocol
- Optional command queue + legacy file mirrors (chat is the primary control surface)

## Quick start

```bash
npm install
npm run dev
```

Open the local URL Vite prints, select something on the canvas, then describe changes in your agent chat (Cursor / Claude / etc. via MCP or the HTTP protocol).

## Agent integration

- Portable guide: [`AGENTS.md`](AGENTS.md)
- Protocol: [`docs/agent-protocol.md`](docs/agent-protocol.md)
- MCP: [`docs/mcp.md`](docs/mcp.md) — `npm run mcp` (canvas must be on `npm run dev`)
- Spacing: [`docs/spacing.md`](docs/spacing.md)
- Discovery while running: `GET /api/v1`

```bash
# terminal 1
npm run dev

# terminal 2 (or via Cursor MCP — see .cursor/mcp.json)
npm run mcp
```

## Stack

- Vite + React + TypeScript
- Scene source of truth: `src/projects/<id>/scene.json`
- Agent protocol: `/api/v1/*` (+ optional Cursor rules under `.cursor/rules/`)

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the canvas |
| `npm run build` | Production build |
| `npm run lint` | Oxlint |
| `npm run preview` | Preview the production build |

## License

MIT
