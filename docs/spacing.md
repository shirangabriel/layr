# Spacing (mandatory)

Never invent one-off gaps. Every new or edited screen must pass this checklist before you mark work done.

## Grid

- **8pt rhythm only**: `8 / 16 / 24 / 32 / 40 / 48…`
- No odd leftovers (`1`, `2`, `3`, `5`, `6`, `7`, `9`…) for layout gaps or margins
- Type leading may use design-system defaults; **element `y` deltas must still land on 8pt**

## Frame chrome

| Rule | Value |
| --- | --- |
| Side inset (L = R) | **24** |
| First content below status bar | `y >= 58` (status bar `54`) |
| Bottom home indicator chrome | `HOME_INDICATOR_HEIGHT = 34` |
| Bottom safe / home indicator | `SAFE_BOTTOM ≈ 34` |
| Primary CTA bottom | `y + height <= screen.height - 34` |

**Equal side margins.** If content width is `W` and screen width is `S`, inset = `(S - W) / 2`. Prefer `W` such that inset is exactly **24** (e.g. on 402 → width **354**; on 390 → width **342**). Never ship **24 / 26**.

## Vertical rhythm — forms / auth

| Relationship | Gap |
| --- | --- |
| Title → subtitle | **8** |
| Subtitle → first field / section | **24–32** |
| Label → its input | **8** |
| Field group → next group | **16–24** |
| Last field / link → primary CTA | **24–32** |
| CTA → footer link | **16–24** |

Same label→field gap for every field on the screen (always **8**).

## Vertical rhythm — onboarding

| Relationship | Gap |
| --- | --- |
| Side inset | **24** |
| Illustration → title | **24–32** |
| Title → body | **8–12** (prefer **8**) |
| Body → CTA | **32+** (8pt multiple) |
| Bottom CTA | same safe bottom as auth |

## Self-check (before done)

1. Pick any two stacked elements → `|y2 - (y1 + h1)|` is an 8pt multiple (or known table value).
2. Left inset === right inset.
3. Matching patterns match (all label→field = 8; all primary buttons share bottom inset).
4. Portrait **and** `landscapeElements` both follow these rules.
