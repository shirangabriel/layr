/**
 * Springs, the way iOS (SwiftUI) and Android (Compose) describe motion, played in the browser as a
 * CSS `linear()` easing sampled from the real curve. Pure functions: also used server-side to bake
 * transitions into the share page.
 */

/** Mass-1 spring: `stiffness` (k) and damping ratio (ζ, 1 = no bounce, < 1 overshoots). */
export interface Spring {
  stiffness: number
  dampingRatio: number
}

/**
 * SwiftUI's `Spring(duration:bounce:)`: perceptual duration in seconds and bounce (0 = none,
 * 0.3 = `.bouncy`). With mass 1: stiffness = (2π / duration)², damping ratio = 1 − bounce.
 */
export function swiftUISpring(duration: number, bounce = 0): Spring {
  return {
    stiffness: (2 * Math.PI / duration) ** 2,
    dampingRatio: bounce >= 0 ? 1 - bounce : 1 / (1 + bounce),
  }
}

/** Progress (0 → 1, may overshoot) at time t seconds, starting at rest. */
export function springAt(s: Spring, t: number): number {
  const w0 = Math.sqrt(s.stiffness)
  const z = s.dampingRatio
  let d: number // remaining displacement, 1 → 0
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z)
    d = Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t))
  } else if (z === 1) {
    d = Math.exp(-w0 * t) * (1 + w0 * t)
  } else {
    const root = Math.sqrt(z * z - 1)
    const r1 = -w0 * (z - root)
    const r2 = -w0 * (z + root)
    d = (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1)
  }
  return 1 - d
}

/** Seconds until the spring stays within `epsilon` of its target. */
export function settleTime(s: Spring, epsilon = 0.001): number {
  const step = 1 / 1000
  let last = 0
  for (let t = 0; t < 10; t += step) {
    if (Math.abs(1 - springAt(s, t)) >= epsilon) last = t
    else if (t - last > 0.25) break
  }
  return last + step
}

const round = (v: number) => Math.round(v * 10000) / 10000

/** The spring as a CSS / Web Animations easing: `linear(…)` over its settle time. */
export function springEasing(s: Spring, samples = 48): { duration: number; easing: string } {
  const seconds = settleTime(s)
  const points: number[] = []
  for (let i = 0; i <= samples; i++) points.push(i === samples ? 1 : round(springAt(s, (seconds * i) / samples)))
  return { duration: Math.round(seconds * 1000), easing: `linear(${points.join(', ')})` }
}
