# Tally — Product Requirements

Tally is a tiny habit tracker. Users pick a few daily habits, check them off,
and see their streaks. Mobile-first, with a simple web companion.

## Platforms

- **Mobile** (primary) — iOS / Android
- **Web** — same features, wider layout

## Users

People who want to build 1–5 small daily habits (drink water, read, walk)
without the noise of a full productivity app.

## Flows

### 1. Onboarding (first launch)

1. **Welcome** — app name, one-line pitch, illustration, "Get started" CTA,
   "I already have an account" link.
2. **Pick habits** — grid of suggested habits (Water, Read, Walk, Meditate,
   Sleep early, No sugar). Multi-select. "Continue" CTA, disabled until 1+ picked.
3. **Reminder time** — choose a daily reminder time. "Enable notifications" CTA,
   "Skip" link.

→ Lands on **Today**.

### 2. Sign in

1. **Sign in** — email, password (with show/hide eye icon), "Sign in" CTA,
   "Forgot password?" link, "Create account" link.

→ Lands on **Today**.

### 3. Daily use

1. **Today** — greeting + date, progress ring ("3 of 5 done"), list of today's
   habits with a checkbox each, floating "+" to add a habit. Bottom tab bar:
   Today · Stats · Settings.
2. **Add habit** — name field, icon picker, frequency (Daily / Weekdays / Custom),
   "Save" CTA.
3. **Habit detail** — habit name, current streak, best streak, 30-day calendar
   heatmap, "Edit" and "Delete" actions.

### 4. Stats

1. **Stats** — weekly completion bar chart, longest streaks list, total check-ins.

### 5. Settings

1. **Settings** — profile row, reminder time, theme (System / Light / Dark),
   "Export data", "Sign out".

## Screen list

| # | Screen | Flow |
| --- | --- | --- |
| 1 | Welcome | Onboarding |
| 2 | Pick habits | Onboarding |
| 3 | Reminder time | Onboarding |
| 4 | Sign in | Sign in |
| 5 | Today | Daily use |
| 6 | Add habit | Daily use |
| 7 | Habit detail | Daily use |
| 8 | Stats | Stats |
| 9 | Settings | Settings |

## Brand

- Name: **Tally**
- Primary color: `#3B82F6` (blue)
- Tone: calm, encouraging, minimal. No exclamation marks in UI copy.
