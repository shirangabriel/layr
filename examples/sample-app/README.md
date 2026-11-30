# Tally — sample external project for Layr

A bare-minimum "product repo" that uses Layr the way a real outside project
would. Use it to exercise Layr features and reproduce bugs.

Its MCP/agent files are what `layr init` generates, except the MCP command
points at this clone (`../../cli/run.mjs`) so it works without `npm link`.

It has no app code on purpose: just a product spec ([docs/PRD.md](docs/PRD.md))
for an agent to design from, plus MCP config wired to this Layr clone.

```
sample-app/
  docs/PRD.md          ← product description (input for wireframes)
  AGENTS.md            ← agent instructions (CLAUDE.md imports it)
  .mcp.json            ← Claude Code → layr mcp
  .cursor/mcp.json     ← Cursor → layr mcp
  .layr/               ← created by Layr: design data for this project
```

## Run

```bash
# 1. Install Layr deps once (from the Layr repo root)
npm install

# 2. Start the canvas for THIS project
cd examples/sample-app
npm run design            # = layr start; writes .layr/runtime.json

# 3. In another terminal, open your agent in this folder
cd examples/sample-app
claude                    # picks up .mcp.json → layr_* tools
```

Check `/mcp` in Claude Code shows `layr` as connected.

Or start it from the Layr repo root, pointing at this folder:

```bash
npm run serve -- --workspace ./examples/sample-app
```

## Test checklist

Run these prompts from the agent in this folder, top to bottom. Note anything
that breaks next to the step.

**Connection**
- [ ] `layr_*` tools are listed; agent can read the scene
- [ ] Controller chip on the canvas shows the agent while it works
- [ ] Stopping `npm run design` removes `.layr/runtime.json`

**Docs → wireframe**
- [ ] "Read docs/PRD.md and create a Tally project for mobile + web, in wireframe."
- [ ] "Create a page per flow (Onboarding, Sign in, Daily use, Stats, Settings) and wireframe every screen in the screen list."
- [ ] Mobile screens have status bar + home indicator, content starts at y ≥ 58

**Point and adjust**
- [ ] Select the Sign in password field on the canvas → "add a show/hide eye icon to this"
- [ ] Select a screen → "tighten the spacing to the 8pt rhythm"
- [ ] Leave a comment pin on Today → "fix the open comments" → comment gets resolved

**Direct manipulation (layout-tree screens)**
- [ ] Drag a habit card to a new slot in the grid; drag one out into the header stack
- [ ] ⌘D duplicates, ⌫ deletes (Undo toast), ⌥↑/⌥↓ moves within its parent
- [ ] Double-click a title or button to edit its text; Esc cancels
- [ ] ⇧↵ selects the parent container, ↵ selects its first child
- [ ] Properties panel: select the habit grid, set gap for **All layouts**; rotate to landscape, switch to **Mobile landscape only** and set columns 6 → portrait keeps 2; ● resets; ⌘Z undoes

**Flows & journeys**
- [ ] "Connect the onboarding screens and create a 'First run' journey" → arrows from the CTAs, journey listed with no gaps
- [ ] Select a button → properties panel **On tap** → pick a screen; arrow appears; ⇧F shows all arrows
- [ ] Journeys panel: new journey from the selected screen, add steps, reorder, highlight → numbered steps, others dimmed, "no link" for unconnected steps
- [ ] Delete a screen that's in a journey → it leaves the journey; ⌘Z brings both back

**Platforms & orientation**
- [ ] Switch to web → "redesign Sign in for web as a split brand/form layout"
- [ ] Adding an element on mobile also appears on web (same id); moving it doesn't
- [ ] "Add landscape layouts for the onboarding screens" (not stretched)
- [ ] "Show Welcome in landscape on an iPhone SE" → agent uses `layr_set_orientation` / `layr_set_device`; chrome and row spacing stay right
- [ ] ⌃G shows the column grid (4 on mobile, 12 on web) and lines up with content margins

**Wireframe → hi-fi**
- [ ] "Switch to Apple HIG with primary #3B82F6 and make Today hi-fi"
- [ ] Repeat with Material; titles change size/weight with the system's type scale
- [ ] Theme set by the agent shows up live in an open browser, and in a second browser
- [ ] "Lint every screen and fix what it finds" → `layr_lint` ends with 0 errors and 0 warnings

**Figma import**
- [ ] Install `figma-plugin/manifest.json` in Figma desktop (Plugins → Development → Import plugin from manifest), export a few frames, drop the `.json` on Layr → new project with the Figma pages, screens on the right devices, theme from the file
- [ ] Import from Figma (sidebar) → "This project" adds the pages to the open project; paste from the plugin's Copy works too
- [ ] With `FIGMA_TOKEN`: `node ../../cli/run.mjs import figma <link>` gives the same result
- [ ] Prototype links show as flow arrows; lint has no errors
- [ ] "Tidy the Figma import" → agent works through the report notes

**Pages & projects**
- [ ] Rename / reorder / delete a page; last page can't be deleted
- [ ] Duplicate the project; edits to the copy don't touch the original

## Reset

```bash
rm -rf .layr     # wipes this project's design data; Layr reseeds on next start
```
