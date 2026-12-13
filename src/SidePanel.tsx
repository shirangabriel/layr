/**
 * The left panel: project switcher on top, then Pages, Journeys and Screens.
 * Navigation lives here; the canvas toolbar (bottom centre) holds view toggles.
 */
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { ProjectMenu } from './ProjectMenu'
import { SideSection } from './SideSection'
import type { MobileScreen, Scene, Selection } from './scene/types'

export type SideSectionId = 'design' | 'pages' | 'journeys' | 'screens'

const SECTIONS_KEY = 'layr-side-sections'

/** Which sections are collapsed, remembered per browser. */
export function useSideSections() {
  const [collapsed, setCollapsed] = useState<Partial<Record<SideSectionId, boolean>>>(() => {
    try {
      return JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? '{}') as Partial<Record<SideSectionId, boolean>>
    } catch {
      return {}
    }
  })
  const set = (id: SideSectionId, value: boolean) =>
    setCollapsed((c) => {
      const next = { ...c, [id]: value }
      localStorage.setItem(SECTIONS_KEY, JSON.stringify(next))
      return next
    })
  return {
    isCollapsed: (id: SideSectionId) => !!collapsed[id],
    toggle: (id: SideSectionId) => set(id, !collapsed[id]),
    expand: (id: SideSectionId) => set(id, false),
  }
}

type ProjectMenuProps = Omit<ComponentProps<typeof ProjectMenu>, 'onDone'>

export function SidePanel({
  projectName,
  projectMenu,
  onClose,
  pinned,
  children,
}: {
  projectName: string
  projectMenu: ProjectMenuProps
  onClose: () => void
  /** Kept above the scrolling sections (the Design settings, whose pickers open popovers). */
  pinned?: ReactNode
  children: ReactNode
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const switcherRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Element
      // The project ⋯ menu is portalled to <body>; clicks in it belong to this menu.
      if (switcherRef.current?.contains(t) || t.closest?.('.context-menu')) return
      setMenuOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.context-menu')) setMenuOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  return (
    <aside className="side-panel" aria-label="Project">
      <div className="side-panel-head">
        <div className="project-switcher" ref={switcherRef}>
          <button
            type="button"
            className={`project-switcher-btn ${menuOpen ? 'is-open' : ''}`}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            title="Switch project"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span className="project-switcher-logo" aria-hidden>
              L
            </span>
            <span className="project-switcher-name">{projectName}</span>
            <svg viewBox="0 0 16 16" width="10" height="10" aria-hidden>
              <path fill="currentColor" d="M3.5 5.5 8 10l4.5-4.5z" />
            </svg>
          </button>
          {menuOpen && <ProjectMenu {...projectMenu} onDone={() => setMenuOpen(false)} />}
        </div>
        <button
          type="button"
          className="side-icon-btn"
          onClick={onClose}
          title="Hide panel (⌘\)"
          aria-label="Hide panel"
        >
          <PanelIcon />
        </button>
      </div>
      {pinned}
      <div className="side-panel-body">{children}</div>
    </aside>
  )
}

export function PanelIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M6 2.5v11" />
    </svg>
  )
}

/** Canvas reading order: row by row (screens within ~half a frame of each other share a row), then left to right. */
function readingOrder(a: MobileScreen, b: MobileScreen) {
  const row = Math.round(a.y / 400) - Math.round(b.y / 400)
  return row || a.x - b.x
}

export function ScreensSection({
  scene,
  allPages,
  selection,
  onFocusScreen,
  collapsed,
  onToggle,
}: {
  scene: Scene
  allPages: boolean
  selection: Selection
  onFocusScreen: (screenId: string) => void
  collapsed: boolean
  onToggle: () => void
}) {
  const groups = allPages
    ? scene.pages.map((p) => ({ page: p, screens: scene.screens.filter((s) => s.pageId === p.id) }))
    : [{ page: null, screens: scene.screens.filter((s) => s.pageId === scene.activePageId) }]
  const count = groups.reduce((n, g) => n + g.screens.length, 0)

  return (
    <SideSection title="Screens" count={count} collapsed={collapsed} onToggle={onToggle} className="screens-section">
      {count === 0 && <p className="side-empty">No screens yet. Ask your agent to build one.</p>}
      {groups.map(({ page, screens }) =>
        screens.length === 0 ? null : (
          <div key={page?.id ?? 'page'}>
            {page && scene.pages.length > 1 && <div className="side-subhead">{page.name}</div>}
            <ul className="side-list">
              {[...screens].sort(readingOrder).map((s) => {
                const states = s.states?.length ?? 0
                const active = selection?.screenId === s.id
                return (
                  <li key={s.id} className={`side-row ${active ? 'is-active' : ''}`}>
                    <button
                      type="button"
                      className="side-row-btn"
                      title={`Show “${s.name}” on the canvas`}
                      onClick={() => onFocusScreen(s.id)}
                    >
                      <span className="side-row-name">{s.name}</span>
                      {states > 0 && (
                        <span className="side-row-meta" title={`${states} ${states === 1 ? 'state' : 'states'}: ${s.states!.map((x) => x.name).join(', ')}`}>
                          +{states}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ),
      )}
    </SideSection>
  )
}
