/**
 * Plays transition plans (src/motion/transitions.ts) with the Web Animations API, and scrubs them
 * under a finger for back gestures. Animations hold their last frame (`fill: both`) until
 * `dispose()`, so the caller can swap the DOM to its resting state first and drop them after,
 * without a flash.
 */
import type { Frame, Timing } from './transitions.ts'

export interface Part {
  el: Element
  frames: Frame[]
}

let linearOk: boolean | null = null
/** CSS `linear()` easing (springs) needs Safari 17.2 / Chrome 113; older browsers get a close curve. */
function easing(t: Timing): string {
  if (!t.easing.startsWith('linear(')) return t.easing
  linearOk ??= typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)') === true
  return linearOk ? t.easing : 'cubic-bezier(0.25, 0.9, 0.3, 1)'
}

export interface Run {
  finished: Promise<void>
  /** Stop and drop every animation (the elements show their own styles again). */
  dispose(): void
}

export function play(parts: Part[], timing: Timing): Run {
  const anims = timing.duration > 0
    ? parts.filter((p) => p.frames.length).map((p) => p.el.animate(p.frames as Keyframe[], { duration: timing.duration, easing: easing(timing), fill: 'both' }))
    : []
  const finished = Promise.all(anims.map((a) => a.finished.catch(() => undefined))).then(() => undefined)
  return { finished, dispose: () => anims.forEach((a) => a.cancel()) }
}

/**
 * A back gesture: `set(p)` scrubs the back animation (0 → `range` of it) under the finger;
 * `release(commit)` finishes it or springs it back with the platform's timing.
 */
export class Scrub {
  private anims: { el: HTMLElement; anim: Animation; frames: Frame[]; before: Record<string, string> }[]
  private timing: Timing
  private range: number

  constructor(parts: Part[], timing: Timing, range = 1) {
    this.timing = timing
    this.range = range
    this.anims = parts
      .filter((p) => p.frames.length)
      .map((p) => {
        const el = p.el as HTMLElement
        const anim = el.animate(p.frames as Keyframe[], { duration: 1000, easing: 'linear', fill: 'both' })
        anim.pause()
        anim.currentTime = 0
        return { el, anim, frames: p.frames, before: inline(el, p.frames) }
      })
  }

  set(p: number) {
    const t = Math.max(0, Math.min(1, p)) * this.range * 1000
    for (const a of this.anims) a.anim.currentTime = t
  }

  /** Animate from where the finger left it to the end (commit) or back to the start. */
  release(commit: boolean): Run {
    const committed = new Map<HTMLElement, Record<string, string>>()
    const runs = this.anims.map(({ el, anim, frames }) => {
      // Freeze the current look as inline style, then animate from it to the target frame.
      anim.commitStyles()
      anim.cancel()
      committed.set(el, inline(el, frames))
      const target = commit ? frames[frames.length - 1]! : frames[0]!
      const { offset: _offset, ...to } = target
      const remaining = commit ? 1 - this.range * 0.5 : 0.6
      return el.animate([to] as Keyframe[], { duration: this.timing.duration * remaining, easing: easing(this.timing), fill: 'both' })
    })
    const finished = Promise.all(runs.map((a) => a.finished.catch(() => undefined))).then(() => undefined)
    return {
      finished,
      dispose: () => {
        runs.forEach((a) => a.cancel())
        // Give the elements back the styles they had before the gesture, except where the page has
        // set new ones since (a screen behind a card that is now the top screen).
        for (const { el, before } of this.anims) {
          const mine = committed.get(el) ?? {}
          for (const [prop, value] of Object.entries(before)) {
            if (el.style.getPropertyValue(prop) === mine[prop]) setInline(el, prop, value)
          }
        }
      },
    }
  }

  dispose() {
    for (const { anim } of this.anims) anim.cancel()
  }
}

const kebab = (prop: string) => prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

/** The element's inline values of the properties some frames animate. */
function inline(el: HTMLElement, frames: Frame[]): Record<string, string> {
  const props = new Set(frames.flatMap((f) => Object.keys(f)).filter((k) => k !== 'offset').map(kebab))
  return Object.fromEntries([...props].map((p) => [p, el.style.getPropertyValue(p)]))
}

function setInline(el: HTMLElement, prop: string, value: string) {
  if (value) el.style.setProperty(prop, value)
  else el.style.removeProperty(prop)
}
