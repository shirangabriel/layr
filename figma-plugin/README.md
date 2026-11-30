# Export to Layr (Figma plugin)

Exports Figma frames as a `.json` file that Layr imports. It runs with your own Figma
session, so it needs **no token and no sign-in**, and works on any file you can open
(view-only files too).

## Install (once)

1. Open the **Figma desktop app** (development plugins don't load in the browser).
2. **Plugins → Development → Import plugin from manifest…**
3. Pick `figma-plugin/manifest.json` from your Layr install. Layr's **Import from Figma**
   dialog shows the full path with a Copy button.

## Use

1. Select the frames to bring over (or nothing, to export the page).
2. **Plugins → Development → Export to Layr**.
3. Choose **Selected**, **This page** or **All pages**, click **Export**, then **Download**
   (or **Copy**).
4. In Layr: drop the file anywhere on the canvas, or **Import from Figma** in the projects
   sidebar (paste works too). Or from a terminal / agent:

   ```bash
   layr import figma design.figma.json [--into active]
   ```

   MCP: `layr_import_figma { "file": "~/Downloads/design.figma.json" }`.

## Format

The same JSON shape as Figma's REST API (`GET /v1/files/:key`): `name`, `document` (pages →
nodes), `components`, `componentSets`, plus a `layr` block (`source`, `version`, `scope`,
`exportedAt`). Layr's importer reads both, so the plugin and the token import give the same
result.

Plain JavaScript, no build step: `code.js` (runs in Figma) and `ui.html` (the panel).
