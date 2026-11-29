# Layr as software (per-project)

Layr is a local design tool. Each product repo is its own domain.

## Mental model

```
ProjectA/                         ProjectB/
  .layr/                            .layr/
    projects/...                      projects/...
    runtime.json  ← port for A        runtime.json  ← port for B
  .cursor/mcp.json                  .cursor/mcp.json
  src/                              src/
```

You do **not** open the Layr source repo to design for ProjectA.

## Set up a project (once)

```bash
cd ProjectA
layr init                 # agents detected from .cursor/, .zed/ (Claude Code always)
layr init --agent all     # or: claude,cursor,zed,codex
layr init --no-start      # write files only
```

Writes the MCP config shown below for each agent, a marked Layr section in
`AGENTS.md` (one instructions file for every agent), `CLAUDE.md` → `@AGENTS.md`,
and `.gitignore` entries for `.layr/runtime.json` + `.layr/state/`. Existing
entries are kept; a different existing `layr` entry needs `--force`.

## Start Layr inside a project

```bash
cd ProjectA
layr start
```

That:

1. Uses **ProjectA** as the workspace (`cwd`)
2. Stores design data in `ProjectA/.layr/`
3. Opens the canvas in the browser
4. Writes `ProjectA/.layr/runtime.json` with the live URL/port

Second project at the same time:

```bash
cd ProjectB
layr start --port 5180
```

Each instance only sees its own `.layr/` data.

## Connect an AI agent (MCP)

Inside **ProjectA** (same folder where you ran `layr start`), configure MCP so the agent talks to **that** instance:

```json
{
  "mcpServers": {
    "layr": {
      "command": "layr",
      "args": ["mcp"]
    }
  }
}
```

How discovery works:

| Priority | Source |
| --- | --- |
| 1 | `LAYR_URL` env (optional override) |
| 2 | `ProjectA/.layr/runtime.json` ← written by `layr start` |
| 3 | fallback `http://localhost:5173` |

So:

1. Terminal: `cd ProjectA && layr start`
2. Cursor: open **ProjectA**, agent uses `layr_*` tools
3. MCP process runs `layr mcp` with cwd = ProjectA → hits ProjectA’s port

No need to hardcode ports in MCP config when using `runtime.json`.

### If Layr isn’t on PATH yet

While developing from a clone of this repo:

```json
{
  "mcpServers": {
    "layr": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/to/layr/mcp/server.ts"],
      "env": {
        "LAYR_AGENT_ID": "cursor-mcp",
        "LAYR_AGENT_NAME": "Cursor"
      }
    }
  }
}
```

Still leave `LAYR_URL` unset so the server reads `.layr/runtime.json` from the project cwd. Or set `"cwd"` to the product project if your host supports it.

## What lives where

| | Layr install | ProjectA / ProjectB |
| --- | --- | --- |
| Role | Software (canvas + protocol) | Domain (product UX scenes) |
| Start | `layr` on PATH / npm | `layr start` in that folder |
| Agent | — | MCP → that folder’s runtime URL |
