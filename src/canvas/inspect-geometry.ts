export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Guide {
  id: string
  axis: 'h' | 'v'
  value: number
  x1: number
  y1: number
  x2: number
  y2: number
}

function right(r: Rect) {
  return r.x + r.w
}

function bottom(r: Rect) {
  return r.y + r.h
}

function cx(r: Rect) {
  return r.x + r.w / 2
}

function cy(r: Rect) {
  return r.y + r.h / 2
}

function contains(outer: Rect, inner: Rect) {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    right(inner) <= right(outer) &&
    bottom(inner) <= bottom(outer)
  )
}

function hGuide(id: string, x1: number, x2: number, y: number): Guide {
  const lo = Math.min(x1, x2)
  const hi = Math.max(x1, x2)
  return {
    id,
    axis: 'h',
    value: Math.round(hi - lo),
    x1: lo,
    y1: y,
    x2: hi,
    y2: y,
  }
}

function vGuide(id: string, y1: number, y2: number, x: number): Guide {
  const lo = Math.min(y1, y2)
  const hi = Math.max(y1, y2)
  return {
    id,
    axis: 'v',
    value: Math.round(hi - lo),
    x1: x,
    y1: lo,
    x2: x,
    y2: hi,
  }
}

/** Place a gap line through the overlapping span, else midway between centers. */
function midAlong(
  a: Rect,
  b: Rect,
  along: 'x' | 'y',
): number {
  if (along === 'y') {
    const top = Math.max(a.y, b.y)
    const bot = Math.min(bottom(a), bottom(b))
    if (bot >= top) return (top + bot) / 2
    return (cy(a) + cy(b)) / 2
  }
  const left = Math.max(a.x, b.x)
  const rightEdge = Math.min(right(a), right(b))
  if (rightEdge >= left) return (left + rightEdge) / 2
  return (cx(a) + cx(b)) / 2
}

/** Insets from outer frame/element to an inner element (Figma nested padding). */
export function measureInsets(outer: Rect, inner: Rect): Guide[] {
  const guides: Guide[] = []
  if (inner.x > outer.x) {
    guides.push(hGuide('inset-l', outer.x, inner.x, cy(inner)))
  }
  if (right(inner) < right(outer)) {
    guides.push(hGuide('inset-r', right(inner), right(outer), cy(inner)))
  }
  if (inner.y > outer.y) {
    guides.push(vGuide('inset-t', outer.y, inner.y, cx(inner)))
  }
  if (bottom(inner) < bottom(outer)) {
    guides.push(vGuide('inset-b', bottom(inner), bottom(outer), cx(inner)))
  }
  return guides.filter((g) => g.value > 0)
}

/** Distances from an element to its parent frame edges. */
export function measureToParent(child: Rect, parent: Rect): Guide[] {
  return measureInsets(parent, child)
}

/**
 * Figma-style spacing between two rects.
 * Side-by-side → single gap; overlapping axis → edge deltas; nested → insets.
 */
export function measureBetween(a: Rect, b: Rect): Guide[] {
  if (contains(a, b)) return measureInsets(a, b)
  if (contains(b, a)) return measureInsets(b, a)

  const guides: Guide[] = []

  if (right(a) <= b.x) {
    guides.push(hGuide('gap-h', right(a), b.x, midAlong(a, b, 'y')))
  } else if (right(b) <= a.x) {
    guides.push(hGuide('gap-h', right(b), a.x, midAlong(a, b, 'y')))
  } else {
    if (Math.round(a.x) !== Math.round(b.x)) {
      guides.push(
        hGuide('edge-l', Math.min(a.x, b.x), Math.max(a.x, b.x), midAlong(a, b, 'y')),
      )
    }
    if (Math.round(right(a)) !== Math.round(right(b))) {
      guides.push(
        hGuide(
          'edge-r',
          Math.min(right(a), right(b)),
          Math.max(right(a), right(b)),
          midAlong(a, b, 'y'),
        ),
      )
    }
  }

  if (bottom(a) <= b.y) {
    guides.push(vGuide('gap-v', bottom(a), b.y, midAlong(a, b, 'x')))
  } else if (bottom(b) <= a.y) {
    guides.push(vGuide('gap-v', bottom(b), a.y, midAlong(a, b, 'x')))
  } else {
    if (Math.round(a.y) !== Math.round(b.y)) {
      guides.push(
        vGuide('edge-t', Math.min(a.y, b.y), Math.max(a.y, b.y), midAlong(a, b, 'x')),
      )
    }
    if (Math.round(bottom(a)) !== Math.round(bottom(b))) {
      guides.push(
        vGuide(
          'edge-b',
          Math.min(bottom(a), bottom(b)),
          Math.max(bottom(a), bottom(b)),
          midAlong(a, b, 'x'),
        ),
      )
    }
  }

  return guides.filter((g) => g.value > 0)
}

/**
 * Element rect in the screen body's coordinate space. Walks the offsetParent
 * chain so nested layout-tree nodes (v2) measure correctly, not just direct
 * absolutely positioned children (v1). Unaffected by canvas zoom transforms.
 */
export function readElementRect(node: HTMLElement, body?: HTMLElement | null): Rect {
  let x = 0
  let y = 0
  let cur: HTMLElement | null = node
  while (cur && cur !== body) {
    x += cur.offsetLeft
    y += cur.offsetTop
    const parent = cur.offsetParent as HTMLElement | null
    if (!body || !parent || !body.contains(parent)) break
    cur = parent
  }
  // Screen content can scroll (it overflows in landscape / on small devices).
  for (let a = node.parentElement; a && a !== body; a = a.parentElement) {
    x -= a.scrollLeft
    y -= a.scrollTop
  }
  return { x, y, w: node.offsetWidth, h: node.offsetHeight }
}

export function readParentRect(node: HTMLElement): Rect {
  return {
    x: 0,
    y: 0,
    w: node.clientWidth,
    h: node.clientHeight,
  }
}
