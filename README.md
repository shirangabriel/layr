# Layr

Agent-driven UI/UX design canvas for mobile, web, and desktop.

Layr is a Figma-like infinite canvas where you describe screens in plain language and an agent designs them — with real device chrome, design systems, and 8pt spacing discipline.

## What you can do

**Design with an agent.** Describe screens in chat; the agent builds them as a layout tree
(stacks, grids, cards, lists of real components) and Layr lays them out and styles them. Select
anything on the canvas and refer to it in chat. Every change comes back with lint, so the agent
fixes its own mistakes.

**Start rough, then go hi-fi.** New projects draw as wireframes (paper and pencil) until the flow is
agreed; switch to hi-fi to render through a design system (Material or Apple HIG), with a
primary colour and font per project.

**One screen, every device.** A project can target mobile, web and desktop. Each screen is one tree
with per-layout overrides, so a form can be a single column on a phone, split in landscape and
centred on the web. Real device frames, status bars and home indicators.

**Map the flow.** Give any element an *On tap* link to another screen and it draws as an arrow
(⇧F shows all of them). Group screens into ordered **journeys** (footer → Journeys) that can
cross pages; lint flags dead ends and broken links.

**Bring Figma designs in.** Export with the bundled *Export to Layr* plugin
([`figma-plugin/`](figma-plugin/README.md)) and drop the `.json` on the canvas, or use
*Import from Figma* in the projects sidebar. No token needed. Pages, frames, auto layout, kit
components, prototype links and the primary colour carry over; the agent can then tidy it up.

**Edit by hand too.** Properties panel for the selected element: change a prop for all layouts or
for this layout only. Drag to reorder or move into a container, copy and paste, undo and redo.

### Also

- Projects with pages (Figma-style), rename, duplicate, delete
- Portrait and landscape layouts on mobile
- Hold ⌥ to inspect spacing; ⌃G for a layout grid; `?` lists every shortcut
- Trackpad pan and pinch zoom
- Outline icon set for nav, actions and fields
- Agent Protocol v1 (HTTP + SSE) with a single-controller lease, so any agent can plug in
- MCP server (`layr mcp`) that hands agents Layr's design rules on connect

## Quick start (Layr as software)

Inside **any product project**:

```bash
cd ProjectA
layr init           # first time: connect your agents, then open the canvas
layr start          # after that: open the canvas; writes .layr/runtime.json
layr import figma <file>   # optional: bring a Figma design in (export with figma-plugin/, or a link + FIGMA_TOKEN)
```

`layr init` writes the MCP config for each agent it finds (Claude Code `.mcp.json`, Cursor `.cursor/mcp.json`, Zed `.zed/settings.json`; `--agent all` for every one), a Layr section in `AGENTS.md`, a `CLAUDE.md` that imports it, the `layr` skill (`.claude/skills/layr`, and `.cursor/skills/layr` for Cursor: the step-by-step workflow for a design session), and `.gitignore` entries. Copies of the skill it wrote are updated on re-run; one you edited is kept unless you pass `--force`. It merges into existing files and is safe to re-run.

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
