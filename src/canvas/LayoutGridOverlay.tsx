import { gridFor } from '../scene/grid'

/** Column grid for the screen's width (⌃G). Display only; ignores pointer events. */
export function LayoutGridOverlay({ width }: { width: number }) {
  const g = gridFor(width)
  return (
    <div
      className="layout-grid-overlay"
      aria-hidden
      style={{
        paddingInline: g.margin,
        columnGap: g.gutter,
        gridTemplateColumns: `repeat(${g.columns}, 1fr)`,
      }}
    >
      {Array.from({ length: g.columns }, (_, i) => (
        <span key={i} />
      ))}
      <em className="layout-grid-label">
        {g.columns} col · {g.margin} margin · {g.gutter} gutter
      </em>
    </div>
  )
}
