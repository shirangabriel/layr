---
name: layr
description: Design app screens, flows and design systems on the Layr canvas through the layr_* MCP tools. Use whenever the user asks to design, wireframe, mock up, redesign or polish a screen, flow, onboarding, dashboard or form; mentions Layr, the canvas, "this screen", "the selected element" or the selection; asks to check Layr feedback or comments; or wants to go hi-fi, set a theme or tokens, import from Figma, share a link, or export a review or tokens for handover.
---

# Designing with Layr

Layr is a canvas where screens are semantic layout trees (`Stack`, `Card`, `Text.role`, spacing tokens)
and the design system does the styling. You edit it through the `layr_*` MCP tools while the user
watches it change live. The full rules (catalog, spacing, chrome, platforms, states, components)
come with the Layr MCP server's instructions. This skill tells you **how to run a session**.

## 0. Connect

1. If there are no `layr_*` tools, or they fail to connect: in the product repo, ask the user to run
   `layr init` once (writes the MCP config), then `layr start` (keep it running), and restart the agent.
2. `layr_acquire_controller`. Hold the lease while working and `layr_release_controller` when you hand back.
3. Once per session: `layr_get_catalog` (components, props, icons, devices, tokens) and `layr_get_project`
   (platforms, fidelity, theme). Don't guess component props or icon names; the catalog has them.

## 1. Find out what "this" is

- "This", "here", "the selected…": `layr_get_selection` first. Its `elementId` is the node id.
- Otherwise `layr_get_scene` and work on the **active page** unless the user names another.
- Ambiguous scope (which screen, which platform, new page or not)? Pick the obvious default and say so.
  Ask only when the answer changes what you build.

## 2. Pick the workflow

### New screen or flow
1. Sketch the flow in your head first: screens, the primary action of each, where each one leads.
2. One `layr_mutate_scene` call per screen: `addScreen` (mobile: `statusBar`, `homeIndicator`, `deviceId`),
   then a full `replaceTree` with inline children. Prefix node ids with the screen id (`signin/email`).
3. Repeated UI (cards, rows, chips) becomes a project component (`defineComponent`) and `Instance` nodes
   before the second copy, not after.
4. Wire it: `action: { type: "navigate", to }` on the tapped nodes, and `addJourney` for the flow. Add
   `transition` only when the default is wrong (`modal` for a task that interrupts, `fade` between peers);
   each platform plays it natively in the device preview and share links.
5. Data-driven screens get `loading`, `empty` and `error` states (`setScreenState`), never duplicate screens.
6. Other platforms or landscape the project targets: node `overrides` (`web`, `mobile:landscape`),
   a real redesign, not a stretched column.

### Edit what's there
Small, targeted ops (`updateNode`, `addNode`, `moveNode`, `removeNode`). Read the tree before you patch it.
Rebuild with `replaceTree` only when the structure is wrong. Legacy screens with absolute `elements`
get rebuilt as a tree when touched.

### "Check Layr" / feedback / comments
`layr_list_feedback` → for each item `layr_get_feedback_crop` (look at it) → fix using the recorded
screen, state, layout and node ids → render to verify → `layr_resolve_comment` with a one-line reply
saying what changed. Plain comments: `layr_list_comments`.

### Look and feel
- Stay in **wireframe** until the user says the flow is agreed. Never switch fidelity on your own.
- Theme on request: `layr_set_theme` (Material / Apple, primary, font). A brand system goes in
  `layr_set_tokens` (`designSystem: "custom"`); read it back with `layr_get_tokens`.
- Contrast problems are fixed in the tokens, not per screen.

### Import from Figma
`layr_import_figma` (a plugin `file`, or a `url` if `FIGMA_TOKEN` is set; otherwise ask for a plugin export),
then tidy: `layr_get_import_report` + `layr_lint`, fix structure (rows of cards → `Grid`, rows → `List`),
real icon glyphs, actions for dropped links, and a journey for the main flow.

### Hand over
- Review file: `layr_export_review` (clickable HTML, prints to PDF).
- Code: `layr_export_tokens` (`css` or `compose`).
- Phone check: `layr_preview_link` (needs `layr start --lan`).
- Public link: `layr_share`. **Ask first**: it puts the designs on a public URL.

## 3. Look at it

After every screen you build or change substantially:
`layr_render_screen` (or `layr_render_screens` for a flow) and actually look at the image.
Add `state: "all"` when it has states, `layout: "web"` / `"mobile:landscape"` for other targets,
`fullLength: true` for scrolling screens. Fix what looks off (hierarchy, crowding, one clear primary
CTA, text that wraps badly), then render again. Rendering needs the canvas open in a browser with
the screen on the active page; if it fails, say so rather than skipping the check silently.

## 4. Done means

- [ ] `layr_lint` is clean (errors **and** warnings), including `journey-gap` and `broken-link`.
- [ ] Every new or changed screen rendered and checked, in every targeted layout and state.
- [ ] Flows have navigate actions and a journey; data screens have loading / empty / error.
- [ ] Feedback pins you fixed are resolved with a reply.
- [ ] Lease released.

Then tell the user in a few lines what you built or changed, by screen name, and anything you chose
for them (a default you assumed, a pattern you picked). Don't paste the JSON.

## Taste

Decide quickly, build the whole screen, then refine from the render. One primary action per screen,
title → support → inputs → action, `lg` screen padding, `sm` between a label and its field, `md`–`lg`
between groups. Real-sounding copy, not lorem ipsum. Use the catalog's components (`BottomSheet`,
`Chip`, `Skeleton`, `Stepper`…) instead of faking them with Cards, and catalog icons instead of emoji.
