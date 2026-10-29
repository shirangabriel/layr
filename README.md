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

## Quick start (Layr as software)

Inside **any product project**:

```bash
cd ProjectA
layr start          # opens the canvas; writes .layr/runtime.json
```

Then open an AI agent **in ProjectA**. MCP runs `layr mcp`, which reads `.layr/runtime.json` and talks to that port.

```bash
# Local clone of this repo (Layr not on PATH yet)
npm install
npm start           # same as: layr start  (workspace = cwd)
```

Full flow (ProjectA / ProjectB + agent): [`docs/workspace.md`](docs/workspace.md).

## Agent integration

- Portable guide: [`AGENTS.md`](AGENTS.md)
- Workspaces: [`docs/workspace.md`](docs/workspace.md)
- Protocol: [`docs/agent-protocol.md`](docs/agent-protocol.md)
- MCP: [`docs/mcp.md`](docs/mcp.md) — `npm run mcp` (canvas must be running)
- Spacing: [`docs/spacing.md`](docs/spacing.md)
- Discovery while running: `GET /api/v1`

```bash
# terminal: product project
layr start

# Cursor MCP in that project (see docs/workspace.md)
#   command: layr
#   args: ["mcp"]
```

## Stack

- Vite + React + TypeScript
- Scene source of truth: `<project>/.layr/projects/<id>/scene.json`
- Live instance pointer: `<project>/.layr/runtime.json` (for MCP)
- Agent protocol: `/api/v1/*`

## Scripts

| Command | Description |
| --- | --- |
| `npm start` / `layr start` | Start canvas for cwd; open browser; write runtime.json |
| `npm run mcp` / `layr mcp` | MCP → runtime URL for this project |
| `npm run dev` | Vite only (respects `LAYR_WORKSPACE`) |
| `npm run build` | Production build |
| `npm run lint` | Oxlint |
| `npm run preview` | Preview the production build |

## License

MIT
