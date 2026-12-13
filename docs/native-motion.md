# Native motion and interaction experiences

Status: **step 1 implemented** (transition intents, native playback in the device preview and share links, back gestures) · steps 2–5 proposed · Builds on [architecture-v2.md](architecture-v2.md)

## Goal

> The agent says **what happens** when someone interacts. Each platform plays it **its own way**.

Layr already describes what is on a screen (the layout tree), what it looks like (the design
system) and how screens connect (tap actions, journeys, screen states). It doesn't describe how
the app **behaves**: what a tap feels like, how a screen arrives, what happens while something
loads, how a failure recovers. Today a flow jumps from frame to frame.

This proposal adds that layer, with one rule: **motion is native to each platform.** A `push` is an
iOS push on an iPhone, a Material shared-axis transition with predictive back on Android, and a
View Transition that respects the browser's back button on the web. The scene says the intent once;
the platform decides how it plays.

## Principles

1. **Semantic, like the rest of the tree.** No keyframes, no milliseconds, no bezier curves, no
   timelines in the scene. Intents (`push`, `modal`, `fadeUp`) and characters (`subtle`, `standard`,
   `expressive`), the same way a node has `role` and `tone` rather than font sizes and hex.
2. **Motion follows the OS, not the design system.** A custom-branded app still pushes like iOS on an
   iPhone and supports predictive back on Android. The design system decides the look; the device's
   platform decides the motion.
3. **Native units per platform.** iOS and Material 3 Expressive describe motion as springs, while the
   web uses durations and easing curves. There is no shared millisecond value; each platform has its
   own tokens, and the semantic controls map onto each.
4. **Good defaults, zero authoring.** A project with no motion written at all still plays native
   transitions, press feedback and state changes. Authoring only changes intent or character.
5. **Same JSON on every layout.** Like tap actions, motion intent isn't per layout. Its rendering is
   per platform.
6. **Honest preview, native export.** The browser preview is a faithful simulation. What ships native
   is the export (SwiftUI, Compose, CSS).

## Which platform plays

| Where | Motion platform |
| --- | --- |
| Canvas, mobile screen | The screen's device: `deviceId` → `DevicePreset.platform` (`ios` / `android`) |
| Canvas, web / desktop layout | `web` (desktop uses web motion until a desktop pack exists) |
| Device preview on a phone | The phone's OS (user agent), overridable in the preview menu |
| Share link | The viewer's OS, with an iOS / Android / Web switch in the viewer |
| Render / export | An explicit `motionPlatform` parameter |

`src/scene/devices.ts` already tags every preset with `platform: 'ios' | 'android' | 'web' | 'desktop'`,
so no new screen field is needed. A **motion platform toggle** on the canvas toolbar (iOS · Android ·
Web) previews the same screen on the other OS without changing its device.

## Model

### 1. Interaction experiences

An **experience** is everything that happens around one interaction, attached to the node that
triggers it:

```
Trigger    tap, long press, swipe, pull to refresh, submit, appear
Response   press feedback, state change, motion, haptic
Outcomes   success / error / empty / slow, each a screen state or a navigation, with its transition
Recovery   retry, undo, back, dismiss
```

It's an extension of today's `action`, not a new object type, so it stays on the canvas and next to
the node.

```json
{
  "id": "habit/delete",
  "component": "Button",
  "label": "Delete",
  "variant": "danger",
  "action": {
    "type": "setState",
    "state": "deleting",
    "feedback": { "haptic": "warning" },
    "outcomes": {
      "success": { "type": "back", "then": { "snackbar": "habit/undo" } },
      "error":   { "type": "setState", "state": "delete-failed" }
    },
    "safety": "undo"
  }
}
```

#### Action types

| Type | Today | Proposed |
| --- | --- | --- |
| `navigate` | `{ to }` | + `transition?`, `outcomes?` |
| `back` | yes | + `transition?` (defaults to the reverse of how the screen arrived) |
| `setState` | no | `{ state, transition? }`: switches the current screen's state (`submitting`, `success`, …) |
| `dismiss` | no | closes the nearest `BottomSheet` / `Dialog` / `Snackbar` with its native exit |
| `toggle` | no | flips a node's `hidden` (expanders, reveal password) |

Every action may also carry:

| Key | Values | Meaning |
| --- | --- | --- |
| `trigger` | `tap` (default), `longPress`, `swipeLeading`, `swipeTrailing`, `pullToRefresh`, `submit`, `appear` | What starts it |
| `transition` | see the intents table below | How the change plays |
| `feedback` | `{ press?: "native" \| "none", haptic?: "light" \| "medium" \| "success" \| "warning" \| "error" \| "selection" }` | Immediate response |
| `outcomes` | `{ success?, error?, empty?, slow? }`, each an action | What happens after; previewable by forcing one |
| `safety` | `"confirm"` (dialog first) \| `"undo"` (snackbar after) | For destructive actions |
| `optimistic` | boolean | Show `success` immediately, roll back on `error` |

`outcomes` are design-time branches, not logic: there are no variables, conditions or data. The
preview plays `success` by default and can be forced to any other (see Preview).

### 2. Transition intents

Set on an action's `transition`; when unset, the platform's default for that kind of change applies.

| Intent | Use for |
| --- | --- |
| `push` | Hierarchical navigation forward (list → detail) |
| `modal` | A task that interrupts (compose, add, sign in) |
| `sheet` | Presenting a `BottomSheet` |
| `dialog` | Presenting a `Dialog` |
| `tab` | Switching top-level destinations |
| `fade` | Peer change, no hierarchy |
| `sharedElement` | A node continues into the next screen (thumbnail → hero); pair with `motionKey` |
| `none` | Instant |

### 3. Node motion

A node may carry a small `motion` object. It's per layout like any other prop, so it can go in
`overrides` (e.g. no stagger on web).

```json
{ "id": "home/list", "component": "List", "motion": { "enter": "fadeUp", "stagger": true } }
```

| Key | Values |
| --- | --- |
| `enter` / `exit` | `fade`, `fadeUp`, `scale`, `slideLeading`, `slideTrailing`, `none` |
| `stagger` | boolean, on containers: children enter in sequence |
| `layout` | `true`: size and position changes between states animate (expanders, list reorders) |
| `motionKey` | string shared with a node on another screen, for `sharedElement` |
| `character` | `subtle` \| `standard` \| `expressive`, overriding the project's |

### 4. Character

One project-level setting, overridable per node or action:

| Character | Feel |
| --- | --- |
| `subtle` | Short, no overshoot. Productivity, finance, dense data |
| `standard` | The platform's own defaults |
| `expressive` | Longer, visible bounce, more stagger. Consumer, onboarding, celebration |

Stored as `project.motion = { character: "standard", reducedMotion: "respect" }`.

## Per-platform mapping

### Transitions

| Intent | iOS | Android | Web |
| --- | --- | --- | --- |
| `push` | Slide from trailing edge, previous screen shifts behind with a dim; interactive edge-swipe back | Material shared axis X; predictive back gesture shows the previous screen while dragging | View Transition slide (or crossfade with `subtle`); browser back reverses it |
| `modal` | Card presentation: screen behind scales down and dims; swipe down to dismiss | Full-screen dialog slides up; back gesture dismisses | Fade + scale; `<dialog>` with focus trap; Esc dismisses |
| `sheet` | Sheet with detents, grabber, drag to resize or dismiss | Bottom sheet slides up with drag handle; predictive back | Slides up on narrow widths; side panel or dialog on wide |
| `dialog` | Alert: fade + slight scale down into place | Fade + scale up from 0.8 | Fade + scale |
| `tab` | Instant (system tab bar behaviour) | Fade through | Crossfade |
| `fade` | Crossfade | Fade through | Crossfade |
| `sharedElement` | Matched geometry (zoom transition) | Shared element / container transform | View Transition with a shared `view-transition-name` |
| State change (`setState`) | Spring crossfade of changed nodes | Fade through | Crossfade |

### Feedback

| | iOS | Android | Web |
| --- | --- | --- | --- |
| Press | Highlight dims / scales slightly | Ripple from the touch point | `:hover` + `:active` states, focus ring |
| Haptic `success` / `warning` / `error` | Notification feedback | `CONFIRM` / `REJECT` haptic constants | None |
| Haptic `light` / `medium` / `selection` | Impact / selection feedback | `CLOCK_TICK` / `KEYBOARD_TAP` / `VIRTUAL_KEY` style constants | None |
| Pull to refresh | System refresh control | Material pull-to-refresh indicator | Not offered (lint suggests a refresh button) |
| Swipe actions | Leading / trailing swipe actions, full swipe | Swipe to dismiss with background reveal | Hover actions or a menu |

### Motion tokens

Each platform stores its own native units. The character picks a preset; a custom design system may
override values in `tokens.json` under `motion.<platform>`.

| Token | iOS | Android | Web |
| --- | --- | --- | --- |
| Unit | Spring: `duration` + `bounce` (SwiftUI model) | Spring: `stiffness` + `dampingRatio` (Compose `spring()`), spatial vs effects | `duration` (ms) + `easing` (`cubic-bezier` or `linear()` spring approximation) |
| `subtle` | `.smooth` | `MotionScheme.standard()`, fast specs | Short durations, standard easing |
| `standard` | `.smooth` / `.snappy` per use | `MotionScheme.standard()` | Platform-typical durations, emphasized easing |
| `expressive` | `.bouncy` | `MotionScheme.expressive()` | Longer durations, `linear()` spring with overshoot |

The values in use are in `src/motion/tokens.ts`, one table per platform: iOS `.smooth` springs
(SwiftUI's mapping: stiffness (2π / duration)², damping ratio 1 − bounce), Material 3 standard
motion-scheme springs (default spatial stiffness 700, damping 0.9; effects 1600, 1.0), web
durations with the emphasized curve. Springs play in the browser as a CSS `linear()` easing sampled
from the real curve (`src/motion/spring.ts`). Characters and `tokens.json` overrides come in step 3.

The schema extends `customTokens`:

```json
{
  "motion": {
    "ios":     { "standard": { "duration": 0.5, "bounce": 0.0 } },
    "android": { "standard": { "spatial": { "stiffness": 700, "dampingRatio": 0.9 } } },
    "web":     { "standard": { "duration": 250, "easing": "cubic-bezier(0.2, 0, 0, 1)" } }
  }
}
```

### Reduced motion

Every platform has a reduced-motion setting, and `project.motion.reducedMotion: "respect"` (the
default) follows it: transitions become crossfades, `enter` / `stagger` / bounce are dropped, state
changes stay. The preview menu can force it on to check.

## Preview

| Surface | What plays |
| --- | --- |
| Canvas | Static by default. **Play** on a selected screen plays its entrances and state changes in place; on a journey, plays the flow step by step. Flow arrows show the transition intent as a small label |
| Device preview (`layr_preview_link`) | Everything, on the phone's OS: transitions, gestures (edge swipe back, predictive back, sheet drag), press feedback, haptics where the browser allows |
| Share link | Everything, with an iOS / Android / Web switch |
| Wireframe fidelity | Transitions only (no `enter`, no stagger, no bounce), so reviews stay on flow |

The preview is a **simulation** in the browser, built to feel right: a real spring solver per
platform, gesture-driven back and sheet dismissal, the screen behind a modal scaling. It isn't
UIKit or Compose. Native fidelity comes from the export.

**Forcing outcomes.** The preview's menu sets what actions resolve to: `success` (default), `error`,
`empty` or `slow` (the `submitting` / loading state is held for a few seconds). This is where most
UX problems show up, so it's part of the first slice.

**Step through.** A scrubber plays an experience frame by frame, and a comment can be pinned to a
step ("the undo snackbar leaves too early").

### For agents

`layr_render_screen` returns one PNG, so an agent can't see motion. Add:

- `frames: n` and `motionPlatform` → a filmstrip PNG of `n` evenly spaced frames of a transition or
  state change.
- `layr_render_experience { screenId, nodeId, outcome, motionPlatform }` → the filmstrip of one
  experience from trigger to outcome.

## Lint

New rules, run per motion platform where relevant:

| Rule | Severity | Checks |
| --- | --- | --- |
| `missing-outcome` | warning | A `submit` / data-loading action with no `error` outcome, or no `submitting` / loading state |
| `unsafe-destructive` | warning | A `danger` action without `safety: "confirm"` or `"undo"` |
| `dead-end` | warning | A screen reached by `modal` / `sheet` with no dismiss or back |
| `double-submit` | info | A submit action whose `submitting` state doesn't disable the trigger |
| `unknown-state` | error | `setState` / an outcome names a state the screen doesn't have |
| `orphan-motion-key` | warning | `sharedElement` without a matching `motionKey` on the target screen |
| `motion-overload` | info | More than a few animated `enter`s on one screen, or stagger on a long list |
| `web-history` | warning | A web `modal` / `sheet` that breaks the browser's back button |
| `gesture-conflict` | info | A horizontal swipe trigger on a screen arrived at by iOS `push` (fights edge-swipe back) |

## Export

Extends `layr_export_tokens` and the handover:

| Target | Output |
| --- | --- |
| **iOS (new)** | `Motion.swift`: `Animation` constants per character (`.spring(duration:bounce:)`), transition helpers mapped to `NavigationStack`, `.sheet` + `.presentationDetents`, `.matchedGeometryEffect` / zoom navigation transition, `.sensoryFeedback`. Respects `accessibilityReduceMotion` |
| **Android** | `Motion.kt` added to the Compose theme: a `MotionScheme` per character, `AnimatedContent` / `SharedTransitionLayout` helpers, predictive back notes, haptic mapping |
| **Web** | CSS custom properties for durations and easings, `@view-transition` rules, `::view-transition-*` keyframes, a `prefers-reduced-motion` block |
| **Review HTML** | Each experience as a step list (trigger → response → outcomes) next to its screens |

An **experience spec** (Markdown or JSON) lists every interaction per screen with its trigger,
outcomes, transition per platform and haptic, for engineers to implement against.

## Protocol

Mutations reuse existing ops:

- Actions, `motion` and `motionKey` go through `updateNode` (as `action` does today).
- `POST /api/projects/motion { character, reducedMotion }` / MCP `layr_set_motion`, alongside
  fidelity and theme.
- Motion tokens go through `layr_set_tokens` (custom design system).

Reads and renders:

- `GET /api/v1/catalog` gains `transitions`, `enterPresets`, `triggers`, `haptics`, `motionPlatforms`.
- `GET /api/v1/screens/:id/render.png?motionPlatform=android&frames=6`.
- `GET /api/v1/export/tokens?format=swiftui`.

## Build order

Each step ships on its own.

1. **Motion platforms and native transitions.** ✅ Shipped: `action.transition` (`push`, `modal`,
   `sheet`, `dialog`, `fade`, `none`) with per-platform defaults; motion platform from the device
   (device preview: the phone's OS; switchable in its long-press menu); per-platform motion tokens;
   native playback in the device preview (layers per screen, iOS card over the shrunken screen,
   sheets and dialogs animating over their scrim) with back gestures (iOS edge swipe, dragging a card
   or sheet down, Android predictive back from either edge); a **Play** mode on share links and the
   review export with an iOS / Android / Web switch; the catalog's `transitions` and `motion`; a
   transition picker in the properties panel. Reduced Motion turns everything into a short crossfade.
   Not in this step: the canvas toolbar toggle (the canvas has nothing to play until canvas Play,
   step 3); in Play mode sheets and dialogs fade (a screen image can't move its sheet apart from the
   screen); in a Safari tab Safari's own edge swipe handles back (the preview's swipe works from the
   Home Screen).
2. **Experiences.** `setState`, `dismiss`, `toggle`, `outcomes`, `safety`; forcing outcomes in the
   preview; animated state changes; the UX lint rules.
3. **Node motion and agents.** `enter` / `stagger` / `layout` / `sharedElement`, character, filmstrip
   renders, canvas Play.
4. **Export.** SwiftUI motion, Compose `Motion.kt`, CSS view transitions, the experience spec.
5. **Polish.** Haptics in the preview where supported, step-through scrubber, comments on steps.

## Open questions

- **Desktop.** macOS and Windows have their own conventions. Use web motion until a desktop pack
  exists, or design one now?
- **Gestures in the scene.** Is `swipeLeading` / `swipeTrailing` on a `ListItem` enough, or do we
  need drag-to-reorder as a trigger too?
- **Where outcomes live.** On the action (proposed), or as named experiences at screen level that
  actions refer to, so one experience can be reused across several triggers?
- **Desktop web vs mobile web.** Should a web layout on a phone-width viewport use mobile-web motion
  (shorter, sheet-like) rather than desktop web?
- **Haptics in the browser.** iOS Safari has no vibration API; is "describe it, don't play it" good
  enough in the preview?
