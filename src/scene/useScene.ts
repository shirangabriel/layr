import { useCallback, useEffect, useState } from 'react'
import type { Scene } from './types'
import { EMPTY_SCENE } from './types'
import type { SceneMutation } from './mutations'

async function fetchScene(): Promise<Scene> {
  const res = await fetch('/api/scene')
  if (!res.ok) throw new Error('Failed to load scene')
  return (await res.json()) as Scene
}

export function useScene(activeProjectId: string) {
  const [scene, setScene] = useState<Scene>(EMPTY_SCENE)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const next = await fetchScene()
      setScene(next)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load scene')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setLoading(true)
    void refresh()
  }, [refresh, activeProjectId])

  useEffect(() => {
    const onUpdate = (data: { revision?: number }) => {
      if (typeof data?.revision === 'number') setRevision(data.revision)
      void refresh()
    }

    const hot = import.meta.hot
    if (hot) {
      hot.on('scene:update', onUpdate)
      return () => {
        hot.off('scene:update', onUpdate)
      }
    }

    const id = window.setInterval(() => {
      void fetch('/api/scene/revision')
        .then((r) => r.json())
        .then((j: { revision: number }) => {
          if (j.revision !== revision) {
            setRevision(j.revision)
            void refresh()
          }
        })
        .catch(() => {})
    }, 1500)
    return () => window.clearInterval(id)
  }, [refresh, revision])

  const mutate = useCallback(
    async (mutations: SceneMutation | SceneMutation[]) => {
      const res = await fetch('/api/scene/mutate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mutations),
      })
      if (!res.ok) {
        const msg = await res.text()
        throw new Error(msg || 'Mutation failed')
      }
      const body = (await res.json()) as { scene: Scene; revision: number }
      setScene(body.scene)
      setRevision(body.revision)
      return body.scene
    },
    [],
  )

  const replaceScene = useCallback((next: Scene, nextRevision?: number) => {
    setScene(next)
    if (typeof nextRevision === 'number') setRevision(nextRevision)
  }, [])

  return {
    scene,
    loading,
    error,
    refresh,
    mutate,
    revision,
    replaceScene,
  }
}
