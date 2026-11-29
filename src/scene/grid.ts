/**
 * Layout grids per device width (Material-style breakpoints). Used for the
 * default `Grid` column count, the canvas column overlay (⌃G), and served to
 * agents in the catalog. Margins match the recommended root padding.
 */
export interface LayoutGrid {
  /** Breakpoint name. */
  name: 'compact' | 'medium' | 'expanded'
  columns: number
  /** Outer margin, px (left = right). */
  margin: number
  /** Gap between columns, px. */
  gutter: number
}

export const LAYOUT_GRIDS: (LayoutGrid & { minWidth: number })[] = [
  { name: 'compact', minWidth: 0, columns: 4, margin: 24, gutter: 16 },
  { name: 'medium', minWidth: 600, columns: 8, margin: 32, gutter: 24 },
  { name: 'expanded', minWidth: 1024, columns: 12, margin: 32, gutter: 24 },
]

export function gridFor(width: number): LayoutGrid {
  const g = [...LAYOUT_GRIDS].reverse().find((x) => width >= x.minWidth) ?? LAYOUT_GRIDS[0]!
  return { name: g.name, columns: g.columns, margin: g.margin, gutter: g.gutter }
}
