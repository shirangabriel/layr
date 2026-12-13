import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ContextMenu } from './ContextMenu'
import type { SceneMutation } from './scene/mutations'
import type { Scene, ScenePage } from './scene/types'
import { figmaImportOfPage, type FigmaImportGroup } from './import/figma/groups'
import { SideAddButton, SideSection } from './SideSection'

interface Props {
  scene: Scene
  mutate: (mutations: SceneMutation | SceneMutation[]) => Promise<Scene>
  onActivePageChange?: (pageId: string) => void
  /** "All" view: every page as a section on one canvas. */
  allActive?: boolean
  onShowAll?: () => void
  /** All view drawn flat (no section panels); toggled from the All tab. */
  allFlat?: boolean
  onToggleFlat?: () => void
  /** `tabs`: floating tab strip (panel closed). `list`: a section of the left panel. */
  layout?: 'tabs' | 'list'
  collapsed?: boolean
  onToggleCollapsed?: () => void
}

export function PagesBar({
  scene,
  mutate,
  onActivePageChange,
  allActive = false,
  onShowAll,
  allFlat = false,
  onToggleFlat,
  layout = 'tabs',
  collapsed = false,
  onToggleCollapsed,
}: Props) {
  const pages = scene.pages ?? []
  const activePageId = scene.activePageId
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [menu, setMenu] = useState<{
    pageId: string
    x: number
    y: number
  } | null>(null)
  const renameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!renamingId) return
    renameRef.current?.focus()
    renameRef.current?.select()
  }, [renamingId])

  const startRename = (page: ScenePage) => {
    setMenu(null)
    setRenamingId(page.id)
    setRenameValue(page.name)
  }

  const commitRename = async () => {
    if (!renamingId) return
    const page = pages.find((p) => p.id === renamingId)
    const next = renameValue.trim()
    setRenamingId(null)
    if (!page || !next || next === page.name) return
    await mutate({
      op: 'updatePage',
      pageId: renamingId,
      props: { name: next },
    })
  }

  const switchPage = async (pageId: string) => {
    if (pageId !== activePageId) await mutate({ op: 'setActivePage', pageId })
    onActivePageChange?.(pageId)
  }

  const addPage = async () => {
    const n = pages.length + 1
    const result = await mutate({
      op: 'addPage',
      page: { id: `page-${n}`, name: `Page ${n}` },
    })
    onActivePageChange?.(result.activePageId)
  }

  const deletePage = async (pageId: string) => {
    if (pages.length <= 1) return
    const page = pages.find((p) => p.id === pageId)
    if (
      page &&
      !window.confirm(
        `Delete “${page.name}”? Screens on this page will be removed.`,
      )
    ) {
      return
    }
    const result = await mutate({ op: 'removePage', pageId })
    onActivePageChange?.(result.activePageId)
  }

  /** Remove every page one Figma import added (one undo step). */
  const removeImport = async (group: FigmaImportGroup) => {
    const n = group.pageIds.length
    if (
      !window.confirm(
        `Remove this Figma import? ${n} ${n === 1 ? 'page' : 'pages'} and ${group.screens} ${group.screens === 1 ? 'screen' : 'screens'} will be removed. You can undo this.`,
      )
    ) {
      return
    }
    const result = await mutate(group.pageIds.map((pageId) => ({ op: 'removePage' as const, pageId })))
    onActivePageChange?.(result.activePageId)
  }

  const movePage = async (pageId: string, dir: -1 | 1) => {
    const idx = pages.findIndex((p) => p.id === pageId)
    if (idx < 0) return
    const next = idx + dir
    if (next < 0 || next >= pages.length) return
    const ids = pages.map((p) => p.id)
    ;[ids[idx], ids[next]] = [ids[next]!, ids[idx]!]
    await mutate({ op: 'reorderPages', pageIds: ids })
  }

  const openMenu = (e: MouseEvent, pageId: string) => {
    e.preventDefault()
    e.stopPropagation()
    setMenu({ pageId, x: e.clientX, y: e.clientY })
  }

  const menuPage = menu ? pages.find((p) => p.id === menu.pageId) : null
  const menuIdx = menu ? pages.findIndex((p) => p.id === menu.pageId) : -1
  const menuImport = menuPage ? figmaImportOfPage(scene, menuPage.id) : undefined
  // Removing every page isn't possible; a project that is all import is deleted from the projects list.
  const importIsAll = !!menuImport && menuImport.pageIds.length >= pages.length

  const menuEl = menu && menuPage && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            { id: 'rename', label: 'Rename' },
            {
              id: 'move-left',
              label: layout === 'list' ? 'Move up' : 'Move left',
              disabled: menuIdx <= 0,
            },
            {
              id: 'move-right',
              label: layout === 'list' ? 'Move down' : 'Move right',
              disabled: menuIdx < 0 || menuIdx >= pages.length - 1,
            },
            {
              id: 'delete',
              label: 'Delete page',
              danger: true,
              disabled: pages.length <= 1,
            },
            ...(menuImport
              ? [
                  {
                    id: 'remove-import',
                    label: importIsAll
                      ? 'Remove Figma import (delete the project instead)'
                      : `Remove Figma import (${menuImport.pageIds.length} ${menuImport.pageIds.length === 1 ? 'page' : 'pages'})`,
                    danger: true,
                    disabled: importIsAll,
                  },
                ]
              : []),
          ]}
          onAction={(id) => {
            if (id === 'rename') startRename(menuPage)
            if (id === 'move-left') void movePage(menuPage.id, -1)
            if (id === 'move-right') void movePage(menuPage.id, 1)
            if (id === 'delete') void deletePage(menuPage.id)
            if (id === 'remove-import' && menuImport) void removeImport(menuImport)
          }}
          onClose={() => setMenu(null)}
        />
  )

  const renameInput = (
    <input
      ref={renameRef}
      className="pages-tab-input"
      value={renameValue}
      aria-label="Rename page"
      onChange={(e) => setRenameValue(e.target.value)}
      onBlur={() => {
        void commitRename()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          void commitRename()
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          setRenamingId(null)
        }
      }}
      onClick={(e) => e.stopPropagation()}
    />
  )

  if (layout === 'list') {
    const screensOn = (pageId: string) => scene.screens.filter((x) => x.pageId === pageId).length
    return (
      <SideSection
        title="Pages"
        collapsed={collapsed}
        onToggle={() => onToggleCollapsed?.()}
        actions={<SideAddButton label="Add page" onClick={() => void addPage()} />}
      >
        <ul className="side-list" role="tablist" aria-orientation="vertical" aria-label="Pages">
          {onShowAll && (
            <li className={`side-row ${allActive ? 'is-active' : ''}`} role="presentation">
              <button
                type="button"
                role="tab"
                aria-selected={allActive}
                className="side-row-btn"
                title="Show every page on one canvas"
                onClick={onShowAll}
              >
                <span className="side-row-name">All pages</span>
                {!allActive && <span className="side-row-meta">{scene.screens.length}</span>}
              </button>
              {allActive && onToggleFlat && (
                <button
                  type="button"
                  className={`pages-tab-flat ${allFlat ? 'is-on' : ''}`}
                  title={allFlat ? 'Group screens by page' : 'Show every screen without page sections'}
                  aria-pressed={allFlat}
                  onClick={onToggleFlat}
                >
                  {allFlat ? 'Flat' : 'Sections'}
                </button>
              )}
            </li>
          )}
          {pages.map((page) => {
            const isActive = !allActive && page.id === activePageId
            return (
              <li key={page.id} className={`side-row ${isActive ? 'is-active' : ''}`} role="presentation">
                {renamingId === page.id ? (
                  renameInput
                ) : (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className="side-row-btn"
                    title="Double-click to rename · right-click for more"
                    onClick={() => void switchPage(page.id)}
                    onDoubleClick={() => startRename(page)}
                    onContextMenu={(e) => openMenu(e, page.id)}
                  >
                    <span className="side-row-name">{page.name}</span>
                    <span className="side-row-meta">{screensOn(page.id)}</span>
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        {menuEl}
      </SideSection>
    )
  }

  return (
    <div className="pages-bar" role="tablist" aria-label="Pages">
      <div className="pages-bar-tabs">
        {onShowAll && (
          <div className={`pages-tab pages-tab-all ${allActive ? 'is-active' : ''}`} role="presentation">
            <button
              type="button"
              role="tab"
              aria-selected={allActive}
              className="pages-tab-btn"
              title="Show every page on one canvas"
              onClick={onShowAll}
            >
              All
            </button>
            {allActive && onToggleFlat && (
              <button
                type="button"
                className={`pages-tab-flat ${allFlat ? 'is-on' : ''}`}
                title={allFlat ? 'Group screens by page' : 'Show every screen without page sections'}
                aria-pressed={allFlat}
                onClick={onToggleFlat}
              >
                {allFlat ? 'Flat' : 'Sections'}
              </button>
            )}
          </div>
        )}
        {pages.map((page) => {
          const isActive = !allActive && page.id === activePageId
          const isRenaming = renamingId === page.id
          return (
            <div
              key={page.id}
              className={`pages-tab ${isActive ? 'is-active' : ''}`}
              role="presentation"
            >
              {isRenaming ? (
                renameInput
              ) : (
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className="pages-tab-btn"
                  onClick={() => {
                    void switchPage(page.id)
                  }}
                  onDoubleClick={() => startRename(page)}
                  onContextMenu={(e) => openMenu(e, page.id)}
                >
                  {page.name}
                </button>
              )}
            </div>
          )
        })}
        <button
          type="button"
          className="pages-tab-add"
          title="New page"
          aria-label="Add page"
          onClick={() => {
            void addPage()
          }}
        >
          +
        </button>
      </div>

      {menuEl}
    </div>
  )
}