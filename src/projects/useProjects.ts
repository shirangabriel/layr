import { useCallback, useEffect, useState } from 'react'
import type { ProjectMeta } from './types'
import type { Scene } from '../scene/types'

interface ProjectsPayload {
  activeId: string
  recents: string[]
  projects: ProjectMeta[]
}

export function useProjects() {
  const [projects, setProjects] = useState<ProjectMeta[]>([])
  const [activeId, setActiveId] = useState('')
  const [recents, setRecents] = useState<string[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    const res = await fetch('/api/projects')
    if (!res.ok) throw new Error('Failed to load projects')
    const data = (await res.json()) as ProjectsPayload
    setProjects(data.projects)
    setActiveId(data.activeId)
    setRecents(data.recents)
    setLoading(false)
    return data
  }, [])

  useEffect(() => {
    void refresh().catch(() => setLoading(false))
  }, [refresh])

  useEffect(() => {
    const onUpdate = () => {
      void refresh().catch(() => {})
    }
    const hot = import.meta.hot
    if (hot) {
      hot.on('projects:update', onUpdate)
      return () => {
        hot.off('projects:update', onUpdate)
      }
    }
    return undefined
  }, [refresh])

  const createProject = useCallback(
    async (name: string) => {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, activate: true }),
      })
      if (!res.ok) throw new Error(await res.text())
      await refresh()
    },
    [refresh],
  )

  const switchProject = useCallback(
    async (projectId: string) => {
      const res = await fetch('/api/projects/active', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data = (await res.json()) as {
        scene: Scene
        activeId: string
        revision: number
      }
      await refresh()
      return data
    },
    [refresh],
  )

  const renameProject = useCallback(
    async (projectId: string, name: string) => {
      const res = await fetch('/api/projects/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, name }),
      })
      if (!res.ok) throw new Error(await res.text())
      await refresh()
    },
    [refresh],
  )

  const duplicateProject = useCallback(
    async (projectId: string) => {
      const res = await fetch('/api/projects/duplicate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, activate: true }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data = (await res.json()) as {
        scene: Scene
        activeId: string
        revision: number
      }
      await refresh()
      return data
    },
    [refresh],
  )

  const deleteProject = useCallback(
    async (projectId: string) => {
      const res = await fetch('/api/projects/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data = (await res.json()) as {
        deletedId: string
        scene: Scene
        activeId: string
        revision: number
      }
      await refresh()
      return data
    },
    [refresh],
  )

  const activeProject = projects.find((p) => p.id === activeId) ?? null

  const recentProjects = recents
    .map((id) => projects.find((p) => p.id === id))
    .filter((p): p is ProjectMeta => !!p)

  return {
    projects,
    activeId,
    activeProject,
    recentProjects,
    loading,
    refresh,
    createProject,
    switchProject,
    renameProject,
    duplicateProject,
    deleteProject,
  }
}
