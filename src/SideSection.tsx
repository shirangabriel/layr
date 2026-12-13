import type { ReactNode } from 'react'

/** A collapsible section of the left panel: Pages, Journeys, Screens. */
export function SideSection({
  title,
  count,
  collapsed,
  onToggle,
  actions,
  children,
  className = '',
}: {
  title: string
  count?: number
  collapsed: boolean
  onToggle: () => void
  /** Buttons on the right of the header (add, arrange…). */
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`side-section ${collapsed ? 'is-collapsed' : ''} ${className}`} aria-label={title}>
      <div className="side-section-head">
        <button type="button" className="side-section-toggle" aria-expanded={!collapsed} onClick={onToggle}>
          <svg className="side-section-chevron" viewBox="0 0 16 16" width="10" height="10" aria-hidden>
            <path fill="currentColor" d="M5.5 3.5 10 8l-4.5 4.5z" />
          </svg>
          {title}
          {count !== undefined && <span className="side-section-count">{count}</span>}
        </button>
        {actions && <span className="side-section-actions">{actions}</span>}
      </div>
      {!collapsed && <div className="side-section-body">{children}</div>}
    </section>
  )
}

export function SideAddButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="side-icon-btn" title={label} aria-label={label} onClick={onClick} disabled={disabled}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
        <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  )
}
