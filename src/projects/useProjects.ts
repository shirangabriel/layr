import { useCallback, useEffect, useState } from 'react'
import type { Fidelity, ProjectMeta, ProjectReviewView, ProjectTheme, TargetPlatform } from './types'
import { normalizeProjectMeta } from './types'
import type { Scene } from '../scene/types'

/** Partial theme update; `null` resets a field to the design-system default. */
export type ThemePatch = { [K in keyof ProjectTheme]?: ProjectTheme[K] | null }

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
    setProjects(data.projects.map((p) => normalizeProjectMeta(p)))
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
    async (name: string, platforms: TargetPlatform[] = ['mobile']) => {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, platforms, activate: true }),
      })
      if (!res.ok) throw new Error(await res.text())
      const body = (await res.json()) as {
        project: ProjectMeta
        scene?: Scene
        revision?: number
      }
      await refresh()
      return body
    },
    [refresh],
  )

  const setActivePlatform = useCallback(
    async (activePlatform: TargetPlatform, projectId?: string) => {
      const res = await fetch('/api/projects/platform', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, activePlatform }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data = (await res.json()) as {
        project: ProjectMeta
        scene: Scene
        revision: number
        activeId: string
      }
      await refresh()
      return data
    },
    [refresh],
  )

  const setFidelity = useCallback(
    async (fidelity: Fidelity, projectId?: string) => {
      const res = await fetch('/api/projects/fidelity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, fidelity }),
      })
      if (!res.ok) throw new Error(await res.text())
      await refresh()
    },
    [refresh],
  )

  const setReviewView = useCallback(
    async (review: ProjectReviewView, projectId?: string) => {
      const res = await fetch('/api/projects/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, ...review }),
      })
      if (!res.ok) throw new Error(await res.text())
      await refresh()
    },
    [refresh],
  )

  const setTheme = useCallback(
    async (patch: ThemePatch, projectId?: string) => {
      const target = projectId ?? activeId
      // Optimistic: pickers respond immediately; the server echo confirms.
      setProjects((list) =>
        list.map((p) => {
          if (p.id !== target) return p
          const theme: ProjectTheme = { ...p.theme }
          for (const [k, v] of Object.entries(patch) as [keyof ProjectTheme, string | null][]) {
            if (v === null || (k === 'font' && v === 'pack')) delete theme[k]
            else theme[k] = v
          }
          return { ...p, theme }
        }),
      )
      const res = await fetch('/api/projects/theme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: target, ...patch }),
      })
      if (!res.ok) {
        await refresh()
        throw new Error(await res.text())
      }
      await refresh()
    },
    [activeId, refresh],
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
  const activeNormalized = activeProject
    ? normalizeProjectMeta(activeProject)
    : null

  const recentProjects = recents
    .map((id) => projects.find((p) => p.id === id))
    .filter((p): p is ProjectMeta => !!p)

  return {
    projects,
    activeId,
    activeProject: activeNormalized,
    recentProjects,
    loading,
    refresh,
    createProject,
    setActivePlatform,
    setFidelity,
    setReviewView,
    setTheme,
    switchProject,
    renameProject,
    duplicateProject,
    deleteProject,
  }
}
