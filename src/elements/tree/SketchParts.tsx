/** Hand-drawn building blocks for the sketch renderer. */
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Options } from 'roughjs/bin/core'
import { SKETCH_INK, SKETCH_MARKER, SOLID, gen, host, pill, seedOf, type Draw } from './sketch-tokens'

/**
 * Hand-drawn layer behind a node's content. Measures its host and redraws on
 * resize. `sig` identifies the shape (memo key), `draw` produces drawables.
 */
export function Rough({ id, sig, draw }: { id: string; sig: string; draw: Draw }) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<[number, number] | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const w = Math.round(el.clientWidth)
      const h = Math.round(el.clientHeight)
      setSize((prev) => (prev && prev[0] === w && prev[1] === h ? prev : [w, h]))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const paths = useMemo(() => {
    if (!size || size[0] < 2 || size[1] < 2) return []
    const opts: Options = { seed: seedOf(id + sig), roughness: 1.1, bowing: 1.1, stroke: SKETCH_INK, strokeWidth: 1.4 }
    return draw(gen, size[0], size[1], opts).flatMap((d) => gen.toPaths(d))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `sig` stands in for `draw`
  }, [size, id, sig])
  return (
    <div ref={ref} className="sketch-layer" aria-hidden>
      {size && (
        <svg width={size[0]} height={size[1]} overflow="visible">
          {paths.map((p, i) => (
            <path key={i} d={p.d} stroke={p.stroke} strokeWidth={p.strokeWidth} fill={p.fill ?? 'none'} strokeLinecap="round" />
          ))}
        </svg>
      )}
    </div>
  )
}

export function Check({ id, on }: { id: string; on: boolean }) {
  return (
    <span style={host({ width: 22, height: 22, flexShrink: 0 })}>
      <Rough
        id={id}
        sig={`check-${on}`}
        draw={(g, w, h, o) => [g.rectangle(2, 2, w - 4, h - 4, o), ...(on ? [g.linearPath([[5, 11], [9, 16], [18, 5]], { ...o, strokeWidth: 2.2, stroke: SKETCH_MARKER })] : [])]}
      />
    </span>
  )
}

export function Toggle({ id, on }: { id: string; on: boolean }) {
  return (
    <span style={host({ width: 46, height: 26, flexShrink: 0 })}>
      <Rough id={id} sig={`toggle-${on}`} draw={(g, w, h, o) => [...pill()(g, w, h, o), g.circle(on ? w - 13 : 13, h / 2, 16, { ...o, ...(on ? SOLID : {}) })]} />
    </span>
  )
}
