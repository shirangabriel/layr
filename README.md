# Layr

Agent-driven UI/UX design canvas for mobile screens.

Layr is a Figma-like infinite canvas where you describe screens in plain language and an agent designs them — with real device chrome, design systems, and 8pt spacing discipline.

## Features

- Multi-project canvas with rename, duplicate, and delete
- Pluggable design systems (Apple HIG + Material)
- iOS / Android device presets, status bars, and home indicators
- Portrait + landscape layouts
- Option-key inspect mode (Figma-style spacing guides)
- Trackpad pan / pinch zoom
- Curated outline icon/glyph set (`type: "icon"`) for nav, actions, and field affordances
- Cursor agent loop via `pending-command.json` + scene mutations

## Quick start

```bash
npm install
npm run dev
```

Open the local URL Vite prints, then describe a screen in the command bubble.

## Stack

- Vite + React + TypeScript
- Scene source of truth: `src/projects/<id>/scene.json`
- Agent rules: `.cursor/rules/canvas-commands.mdc`, `.cursor/rules/spacing.mdc`

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the canvas |
| `npm run build` | Production build |
| `npm run lint` | Oxlint |
| `npm run preview` | Preview the production build |

## License

MIT
