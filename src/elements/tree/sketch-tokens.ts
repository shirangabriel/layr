/** Sketch (wireframe fidelity) constants and rough.js shape helpers. */
import type { CSSProperties } from 'react'
import rough from 'roughjs'
import type { Drawable, Options } from 'roughjs/bin/core'
import type { RoughGenerator } from 'roughjs/bin/generator'

export const SKETCH_INK = '#2B2A27'
export const SKETCH_PAPER = '#FBFAF6'
/** One accent, like a blue marker: links and "this is the selected one". */
export const SKETCH_MARKER = '#2F6FEB'
export const PENCIL = '#8A877F'
export const SKETCH_FONT_ID = 'architects-daughter'
export const SKETCH_FONT = "'Architects Daughter', 'Comic Neue', 'Segoe Print', 'Bradley Hand', cursive"

export const gen = rough.generator()

export function seedOf(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (Math.abs(h) % 2147483646) + 1
}

export type Draw = (g: RoughGenerator, w: number, h: number, o: Options) => Drawable[]

// —— shape helpers (inset 2px so strokes don't clip) ——
export const box = (o: Options = {}): Draw => (g, w, h, base) => [g.rectangle(2, 2, w - 4, h - 4, { ...base, ...o })]
export const pill = (o: Options = {}): Draw => (g, w, h, base) => {
  const r = Math.min(h / 2 - 2, 14)
  const d = `M ${2 + r} 2 H ${w - 2 - r} A ${r} ${r} 0 0 1 ${w - 2} ${2 + r} V ${h - 2 - r} A ${r} ${r} 0 0 1 ${w - 2 - r} ${h - 2} H ${2 + r} A ${r} ${r} 0 0 1 2 ${h - 2 - r} V ${2 + r} A ${r} ${r} 0 0 1 ${2 + r} 2 Z`
  return [g.path(d, { ...base, ...o })]
}
export const crossedBox: Draw = (g, w, h, o) => [
  g.rectangle(2, 2, w - 4, h - 4, o),
  g.line(4, 4, w - 4, h - 4, { ...o, stroke: PENCIL, strokeWidth: 1 }),
  g.line(w - 4, 4, 4, h - 4, { ...o, stroke: PENCIL, strokeWidth: 1 }),
]
export const crossedCircle: Draw = (g, w, h, o) => {
  const k = Math.min(w, h) * 0.32
  return [
    g.ellipse(w / 2, h / 2, w - 4, h - 4, o),
    g.line(w / 2 - k, h / 2 - k, w / 2 + k, h / 2 + k, { ...o, stroke: PENCIL, strokeWidth: 1 }),
    g.line(w / 2 + k, h / 2 - k, w / 2 - k, h / 2 + k, { ...o, stroke: PENCIL, strokeWidth: 1 }),
  ]
}
export const hLine = (o: Options = {}): Draw => (g, w, h, base) => [g.line(2, h / 2, w - 2, h / 2, { ...base, ...o })]

export const SOLID: Options = { fill: SKETCH_INK, fillStyle: 'solid' }
export const HATCH: Options = { fill: SKETCH_INK, fillStyle: 'hachure', hachureGap: 6, fillWeight: 1 }

export const host = (style: CSSProperties = {}): CSSProperties => ({ position: 'relative', ...style })
