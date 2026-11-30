import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ContextMenu } from './ContextMenu'
import type { ProjectMeta } from './projects/types'

interface Props {
  open: boolean
  projects: ProjectMeta[]
  recentProjects: ProjectMeta[]
  activeId: string
  onSelect: (projectId: string) => void
  onNewProject: () => void
  onImportFigma: () => void
  onRename: (projectId: string, name: string) => void | Promise<void>
  onDuplicate: (projectId: string) => void | Promise<void>
  onDelete: (projectId: string) => void | Promise<void>
  onClose: () => void
}

function FolderIcon() {
  return (
    <svg
      className="projects-item-icon"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden
    >
      <path
        fill="currentColor"
        d="M1.5 3.5A1.5 1.5 0 0 1 3 2h3.17a1.5 1.5 0 0 1 1.06.44L8.56 3.8A.5.5 0 0 0 8.91 4H13a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5v-9z"
      />
    </svg>
  )
}

function MoreIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <circle cx="8" cy="3.5" r="1.25" fill="currentColor" />
      <circle cx="8" cy="8" r="1.25" fill="currentColor" />
      <circle cx="8" cy="12.5" r="1.25" fill="currentColor" />
    </svg>
  )
}

export function ProjectsSidebar({
  open,
  projects,
  recentProjects,
  activeId,
  onSelect,
  onNewProject,
  onImportFigma,
  onRename,
  onDuplicate,
  onDelete,
  onClose,
}: Props) {
  const [menu, setMenu] = useState<{
    projectId: string
    x: number
    y: number
  } | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const renameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!renamingId) return
    renameRef.current?.focus()
    renameRef.current?.select()
  }, [renamingId])

  if (!open) return null

  const startRename = (project: ProjectMeta) => {
    setMenu(null)
    setRenamingId(project.id)
    setRenameValue(project.name)
  }

  const commitRename = async () => {
    if (!renamingId) return
    const project = projects.find((p) => p.id === renamingId)
    const next = renameValue.trim()
    setRenamingId(null)
    if (!project || !next || next === project.name) return
    await onRename(renamingId, next)
  }

  const openMenu = (e: MouseEvent, projectId: string) => {
    e.preventDefault()
    e.stopPropagation()
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setMenu({ projectId, x: rect.right, y: rect.bottom + 4 })
  }

  const renderProjectRow = (project: ProjectMeta, recent = false) => {
    const isRenaming = renamingId === project.id
    const isActive = project.id === activeId

    return (
      <li key={recent ? `recent-${project.id}` : project.id}>
        <div
          className={`projects-item-row ${isActive ? 'is-active' : ''} ${recent ? 'is-recent' : ''}`}
        >
          {isRenaming ? (
            <form
              className="projects-rename"
              onSubmit={(e) => {
                e.preventDefault()
                void commitRename()
              }}
            >
              {!recent && <FolderIcon />}
              <input
                ref={renameRef}
                className="projects-rename-input"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={() => {
                  void commitRename()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setRenamingId(null)
                  }
                }}
                aria-label="Rename project"
              />
            </form>
          ) : (
            <>
              <button
                type="button"
                className={`projects-item ${recent ? 'projects-item-recent' : ''}`}
                onClick={() => onSelect(project.id)}
              >
                {!recent && <FolderIcon />}
                <span className="projects-item-name">{project.name}</span>
              </button>
              <button
                type="button"
                className="projects-item-more"
                title="Project options"
                aria-label={`Options for ${project.name}`}
                onClick={(e) => openMenu(e, project.id)}
              >
                <MoreIcon />
              </button>
            </>
          )}
        </div>
      </li>
    )
  }

  const menuProject = menu
    ? projects.find((p) => p.id === menu.projectId)
    : null

  return (
    <aside className="projects-sidebar" aria-label="Projects">
      <div className="projects-sidebar-header">
        <div className="projects-brand">Layr</div>
        <button
          type="button"
          className="projects-close"
          onClick={onClose}
          title="Close projects"
          aria-label="Close projects panel"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
            <path
              fill="currentColor"
              d="M3.2 3.2a.75.75 0 0 1 1.06 0L8 6.94l3.74-3.74a.75.75 0 1 1 1.06 1.06L9.06 8l3.74 3.74a.75.75 0 1 1-1.06 1.06L8 9.06l-3.74 3.74a.75.75 0 0 1-1.06-1.06L6.94 8 3.2 4.26a.75.75 0 0 1 0-1.06z"
            />
          </svg>
        </button>
      </div>

      <button type="button" className="projects-new" onClick={onNewProject}>
        <span className="projects-new-icon" aria-hidden>
          +
        </span>
        New project
      </button>
      <button type="button" className="projects-new projects-import" onClick={onImportFigma}>
        <span className="projects-new-icon" aria-hidden>
          ↓
        </span>
        Import from Figma
      </button>

      <div className="projects-section">
        <div className="projects-section-label">Projects</div>
        <ul className="projects-list">
          {projects.map((project) => renderProjectRow(project))}
          {projects.length === 0 && (
            <li className="projects-empty">No projects yet</li>
          )}
        </ul>
      </div>

      {recentProjects.length > 0 && (
        <div className="projects-section projects-section-recents">
          <div className="projects-section-label">Recents</div>
          <ul className="projects-list">
            {recentProjects.map((project) => renderProjectRow(project, true))}
          </ul>
        </div>
      )}

      {menu && menuProject && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            { id: 'rename', label: 'Rename' },
            { id: 'duplicate', label: 'Duplicate' },
            {
              id: 'delete',
              label: 'Delete',
              danger: true,
              disabled: projects.length <= 1,
            },
          ]}
          onClose={() => setMenu(null)}
          onAction={(id) => {
            const projectId = menu.projectId
            setMenu(null)
            if (id === 'rename') {
              startRename(menuProject)
              return
            }
            if (id === 'duplicate') {
              void onDuplicate(projectId)
              return
            }
            if (id === 'delete') {
              if (
                !window.confirm(
                  `Delete “${menuProject.name}”? This cannot be undone.`,
                )
              ) {
                return
              }
              void onDelete(projectId)
            }
          }}
        />
      )}
    </aside>
  )
}
