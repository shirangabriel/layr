import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ContextMenu } from './ContextMenu'
import type { SceneMutation } from './scene/mutations'
import type { Scene, ScenePage } from './scene/types'

interface Props {
  scene: Scene
  mutate: (mutations: SceneMutation | SceneMutation[]) => Promise<Scene>
  onActivePageChange?: (pageId: string) => void
  /** "All" view: every page as a section on one canvas. */
  allActive?: boolean
  onShowAll?: () => void
}

export function PagesBar({ scene, mutate, onActivePageChange, allActive = false, onShowAll }: Props) {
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

  return (
    <div className="pages-bar" role="tablist" aria-label="Pages">
      <div className="pages-bar-tabs">
        {onShowAll && pages.length > 1 && (
          <div className={`pages-tab pages-tab-all ${allActive ? 'is-active' : ''}`} role="presentation">
            <button
              type="button"
              role="tab"
              aria-selected={allActive}
              className="pages-tab-btn"
              title="Show every page as a section"
              onClick={onShowAll}
            >
              All
            </button>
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

      {menu && menuPage && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            { id: 'rename', label: 'Rename' },
            {
              id: 'move-left',
              label: 'Move left',
              disabled: menuIdx <= 0,
            },
            {
              id: 'move-right',
              label: 'Move right',
              disabled: menuIdx < 0 || menuIdx >= pages.length - 1,
            },
            {
              id: 'delete',
              label: 'Delete page',
              danger: true,
              disabled: pages.length <= 1,
            },
          ]}
          onAction={(id) => {
            if (id === 'rename') startRename(menuPage)
            if (id === 'move-left') void movePage(menuPage.id, -1)
            if (id === 'move-right') void movePage(menuPage.id, 1)
            if (id === 'delete') void deletePage(menuPage.id)
          }}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  )
}
