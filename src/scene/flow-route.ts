/**
 * Routing helpers for the flow view's right-angled arrows, shared by the canvas (FlowsLayer) and
 * the share / review page (review-html): rounded polylines, and lane order in a column gap.
 */
export type Pt = { x: number; y: number }

/** Right-angled polyline with rounded corners. */
export function rounded(points: Pt[], r = 10): string {
  const pts = points.filter((p, i) => i === 0 || Math.abs(p.x - points[i - 1].x) > 0.5 || Math.abs(p.y - points[i - 1].y) > 0.5)
  // Drop points in the middle of a straight run.
  const clean = pts.filter((p, i) => {
    if (i === 0 || i === pts.length - 1) return true
    const a = pts[i - 1]
    const b = pts[i + 1]
    return !((Math.abs(a.x - p.x) < 0.5 && Math.abs(p.x - b.x) < 0.5) || (Math.abs(a.y - p.y) < 0.5 && Math.abs(p.y - b.y) < 0.5))
  })
  let d = `M ${clean[0].x} ${clean[0].y}`
  for (let i = 1; i < clean.length; i++) {
    const p = clean[i]
    const next = clean[i + 1]
    if (!next) {
      d += ` L ${p.x} ${p.y}`
      break
    }
    const prev = clean[i - 1]
    const k = Math.min(r, Math.hypot(p.x - prev.x, p.y - prev.y) / 2, Math.hypot(next.x - p.x, next.y - p.y) / 2)
    const ux = Math.sign(p.x - prev.x)
    const uy = Math.sign(p.y - prev.y)
    const vx = Math.sign(next.x - p.x)
    const vy = Math.sign(next.y - p.y)
    d += ` L ${p.x - ux * k} ${p.y - uy * k} Q ${p.x} ${p.y} ${p.x + vx * k} ${p.y + vy * k}`
  }
  return d
}

/** A vertical run in a column gap: in at `y1` from one side, out at `y2` on the other. */
export interface Run {
  gap: number
  y1: number
  y2: number
  /** +1: enters from the left; -1: from the right. */
  dir: 1 | -1
  /** Runs in a group share a lane (arrows into the same screen, or the same pair of screens). */
  group: string
}

/** Crossings between runs if each group's lane is at its index in `order`. */
function crossings(runs: Run[], order: string[]): number {
  const at = new Map(order.map((g, i) => [g, i]))
  let n = 0
  for (const p of runs) {
    for (const q of runs) {
      if (p === q || p.group === q.group) continue
      const xp = at.get(p.group)!
      const xq = at.get(q.group)!
      const lo = Math.min(q.y1, q.y2)
      const hi = Math.max(q.y1, q.y2)
      // p's horizontal in (from its side to its lane) and out (from its lane to the other side).
      const inSpan = p.dir === 1 ? xq < xp : xq > xp
      if (inSpan && p.y1 > lo && p.y1 < hi) n++
      const outSpan = p.dir === 1 ? xq > xp : xq < xp
      if (outSpan && p.y2 > lo && p.y2 < hi) n++
    }
  }
  return n
}

/** Lane order in one gap: the fewest crossings among a few natural orders. */
export function laneOrder(runs: Run[]): string[] {
  const groups = [...new Set(runs.map((r) => r.group))]
  if (groups.length < 2) return groups
  const stat = (g: string, f: (r: Run) => number) => {
    const rs = runs.filter((r) => r.group === g)
    return rs.reduce((s, r) => s + f(r), 0) / rs.length
  }
  const keys: ((r: Run) => number)[] = [
    (r) => r.y1,
    (r) => -r.y1,
    (r) => r.y2,
    (r) => -r.y2,
    (r) => (r.y2 - r.y1) * r.dir,
    (r) => (r.y1 - r.y2) * r.dir,
  ]
  let best = groups
  let bestN = Infinity
  for (const f of keys) {
    const order = [...groups].sort((a, b) => stat(a, f) - stat(b, f))
    const n = crossings(runs, order)
    if (n < bestN) {
      bestN = n
      best = order
    }
  }
  return best
}

