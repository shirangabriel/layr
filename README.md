# Layr

Agent-driven UI/UX design canvas for mobile, web, and desktop.

Layr is a Figma-like infinite canvas where you describe screens in plain language and an agent designs them — with real device chrome, design systems, and 8pt spacing discipline.

## Features

- Multi-project canvas with rename, duplicate, and delete
- Multi-platform projects (Mobile / Web / Desktop) with a platform switcher and synced structure
- Pluggable design systems (Apple HIG, Material, Wireframe)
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
layr init           # first time: connect your agents, then open the canvas
layr start          # after that: open the canvas; writes .layr/runtime.json
layr import figma <file>   # optional: bring a Figma design in (export with figma-plugin/, or a link + FIGMA_TOKEN)
```

`layr init` writes the MCP config for each agent it finds (Claude Code `.mcp.json`, Cursor `.cursor/mcp.json`, Zed `.zed/settings.json`; `--agent all` for every one), a Layr section in `AGENTS.md`, a `CLAUDE.md` that imports it, and `.gitignore` entries. It merges into existing files and is safe to re-run.

Then open an AI agent **in ProjectA**. MCP runs `layr mcp`, which reads `.layr/runtime.json` and talks to that port. The MCP server sends Layr's design rules ([`AGENTS.md`](AGENTS.md)) to the agent on connect.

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
- Architecture v2 (proposal): [`docs/architecture-v2.md`](docs/architecture-v2.md)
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
| `layr init` | Connect agents (MCP config + AGENTS.md) for cwd, then start |
| `npm start` / `layr start` | Start canvas for cwd; open browser; write runtime.json |
| `npm run mcp` / `layr mcp` | MCP → runtime URL for this project |
| `npm run dev` | Vite only (respects `LAYR_WORKSPACE`) |
| `npm run build` | Production build |
| `npm run lint` | Oxlint |
| `npm run preview` | Preview the production build |

## License

MIT
