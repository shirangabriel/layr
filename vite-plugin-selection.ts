import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Connect, Plugin, ViteDevServer } from 'vite'
import { createAgentProtocolApi } from './src/agent-protocol/mount.js'
import {
  enqueueCommand,
  readSelection,
  writeSelection,
} from './src/agent-protocol/store.js'
import { applyMutations, type SceneMutation } from './src/scene/mutations.js'
import type { Scene, Selection } from './src/scene/types.js'
import { EMPTY_SCENE } from './src/scene/types.js'
import type { ActiveProjectState, ProjectMeta } from './src/projects/types.js'

const root = path.dirname(fileURLToPath(import.meta.url))
const SELECTION_PATH = path.resolve(root, 'src/scene/selection.json')
const COMMAND_PATH = path.resolve(root, 'src/scene/pending-command.json')
const PROJECTS_DIR = path.resolve(root, 'src/projects')
const ACTIVE_PATH = path.resolve(PROJECTS_DIR, 'active.json')

function writeJson(filePath: string, body: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(body, null, 2)}\n`, 'utf8')
}

function readJson<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T
}

function readBody(req: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return base || 'project'
}

function isSafeProjectId(id: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)
}

function projectDir(id: string) {
  return path.join(PROJECTS_DIR, id)
}

function projectMetaPath(id: string) {
  return path.join(projectDir(id), 'project.json')
}

function projectScenePath(id: string) {
  return path.join(projectDir(id), 'scene.json')
}

function listProjectIds(): string[] {
  if (!fs.existsSync(PROJECTS_DIR)) return []
  return fs
    .readdirSync(PROJECTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && isSafeProjectId(d.name))
    .map((d) => d.name)
}

function readProjectMeta(id: string): ProjectMeta | null {
  const p = projectMetaPath(id)
  if (!fs.existsSync(p)) return null
  return readJson<ProjectMeta | null>(p, null)
}

function touchProject(id: string) {
  const meta = readProjectMeta(id)
  if (!meta) return
  writeJson(projectMetaPath(id), {
    ...meta,
    updatedAt: new Date().toISOString(),
  })
}

/** Syncs selection, commands, projects, and the active scene document. */
export function selectionSyncPlugin(): Plugin {
  let revision = 1
  let serverRef: ViteDevServer | null = null
  let sceneWatcher: fs.FSWatcher | null = null

  let protocolApi: ReturnType<typeof createAgentProtocolApi> | null = null
  let readActiveRef: (() => ActiveProjectState) | null = null

  const bump = () => {
    revision += 1
    serverRef?.ws.send({
      type: 'custom',
      event: 'scene:update',
      data: { revision },
    })
    const activeId = readActiveRef?.().activeId ?? ''
    protocolApi?.publishSceneRevision(revision, activeId)
  }

  const bumpProjects = () => {
    serverRef?.ws.send({ type: 'custom', event: 'projects:update', data: {} })
  }

  const readActive = (): ActiveProjectState => {
    const state = readJson<ActiveProjectState>(ACTIVE_PATH, {
      activeId: '',
      recents: [],
    })
    const ids = listProjectIds()
    if (!state.activeId || !ids.includes(state.activeId)) {
      const fallback = ids[0] ?? ''
      return { activeId: fallback, recents: fallback ? [fallback] : [] }
    }
    return state
  }
  readActiveRef = readActive

  const writeActive = (state: ActiveProjectState) => {
    writeJson(ACTIVE_PATH, state)
    bumpProjects()
  }

  const ensureBootstrap = () => {
    fs.mkdirSync(PROJECTS_DIR, { recursive: true })
    const ids = listProjectIds()
    if (ids.length === 0) {
      const id = 'untitled'
      const now = new Date().toISOString()
      writeJson(projectMetaPath(id), {
        id,
        name: 'Untitled',
        createdAt: now,
        updatedAt: now,
      } satisfies ProjectMeta)
      writeJson(projectScenePath(id), EMPTY_SCENE)
      writeActive({ activeId: id, recents: [id] })
    } else if (!fs.existsSync(ACTIVE_PATH)) {
      writeActive({ activeId: ids[0]!, recents: [ids[0]!] })
    }
  }

  const activeScenePath = () => {
    const { activeId } = readActive()
    if (!activeId) throw new Error('No active project')
    return projectScenePath(activeId)
  }

  const readScene = (): Scene => readJson(activeScenePath(), EMPTY_SCENE)

  const writeScene = (scene: Scene) => {
    const { activeId } = readActive()
    writeJson(projectScenePath(activeId), scene)
    touchProject(activeId)
    bump()
  }

  const watchActiveScene = () => {
    sceneWatcher?.close()
    sceneWatcher = null
    try {
      const file = activeScenePath()
      if (!fs.existsSync(file)) return
      sceneWatcher = fs.watch(file, { persistent: false }, () => bump())
    } catch {
      // no active project yet
    }
  }

  const setActiveProject = (projectId: string) => {
    if (!isSafeProjectId(projectId) || !listProjectIds().includes(projectId)) {
      throw new Error(`Unknown project: ${projectId}`)
    }
    const prev = readActive()
    const recents = [
      projectId,
      ...prev.recents.filter((id) => id !== projectId),
    ].slice(0, 8)
    writeActive({ activeId: projectId, recents })
    touchProject(projectId)
    watchActiveScene()
    bump()
    bumpProjects()
  }

  const uniqueProjectId = (name: string) => {
    const base = slugify(name)
    let id = base
    let n = 2
    const existing = new Set(listProjectIds())
    while (existing.has(id)) {
      id = `${base}-${n}`
      n += 1
    }
    return id
  }

  return {
    name: 'selection-sync',
    configureServer(server) {
      serverRef = server
      ensureBootstrap()

      protocolApi = createAgentProtocolApi({ repoRoot: root })
      server.middlewares.use(protocolApi.middleware)

      if (!fs.existsSync(SELECTION_PATH)) writeJson(SELECTION_PATH, null)
      if (!fs.existsSync(COMMAND_PATH)) {
        writeJson(COMMAND_PATH, { status: 'idle' })
      }

      watchActiveScene()

      // Legacy bridges — write-through to the v1 protocol store.
      server.middlewares.use('/api/selection', (req, res, next) => {
        if (!protocolApi) {
          next()
          return
        }
        const paths = protocolApi.paths
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(readSelection(paths)))
          return
        }
        if (req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const parsed = data ? (JSON.parse(data) as Selection) : null
              writeSelection(paths, parsed)
              res.statusCode = 204
              res.end()
            })
            .catch(() => {
              res.statusCode = 400
              res.end('Invalid JSON')
            })
          return
        }
        next()
      })

      server.middlewares.use('/api/command', (req, res, next) => {
        if (!protocolApi) {
          next()
          return
        }
        const paths = protocolApi.paths
        if (req.method === 'GET') {
          const raw = fs.existsSync(COMMAND_PATH)
            ? fs.readFileSync(COMMAND_PATH, 'utf8')
            : JSON.stringify({ status: 'idle' })
          res.setHeader('Content-Type', 'application/json')
          res.end(raw)
          return
        }
        if (req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const parsed = data
                ? (JSON.parse(data) as {
                    status?: string
                    prompt?: string
                    selection?: Selection
                  })
                : {}
              // Enqueue when the UI (or adapter) posts a pending command.
              if (
                parsed.status === 'pending' &&
                typeof parsed.prompt === 'string' &&
                parsed.prompt.trim()
              ) {
                enqueueCommand(paths, {
                  prompt: parsed.prompt,
                  selection: parsed.selection ?? readSelection(paths),
                })
              } else {
                writeJson(COMMAND_PATH, parsed)
              }
              res.statusCode = 204
              res.end()
            })
            .catch(() => {
              res.statusCode = 400
              res.end('Invalid JSON')
            })
          return
        }
        next()
      })

      server.middlewares.use((req, res, next) => {
        const pathOnly = req.url?.split('?')[0] ?? ''

        if (pathOnly === '/api/projects' && req.method === 'GET') {
          const active = readActive()
          const projects = listProjectIds()
            .map((id) => readProjectMeta(id))
            .filter((p): p is ProjectMeta => !!p)
            .sort((a, b) => a.name.localeCompare(b.name))
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              activeId: active.activeId,
              recents: active.recents,
              projects,
            }),
          )
          return
        }

        if (pathOnly === '/api/projects' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as {
                name?: string
                activate?: boolean
              }
              const name = (body.name || 'Untitled').trim() || 'Untitled'
              const id = uniqueProjectId(name)
              const now = new Date().toISOString()
              writeJson(projectMetaPath(id), {
                id,
                name,
                createdAt: now,
                updatedAt: now,
              } satisfies ProjectMeta)
              writeJson(projectScenePath(id), EMPTY_SCENE)
              if (body.activate !== false) setActiveProject(id)
              else bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true, project: readProjectMeta(id) }))
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to create project')
            })
          return
        }

        if (pathOnly === '/api/projects/active' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as { projectId?: string }
              if (!body.projectId) throw new Error('projectId required')
              setActiveProject(body.projectId)
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  activeId: body.projectId,
                  scene: readScene(),
                  revision,
                }),
              )
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to switch project')
            })
          return
        }

        if (pathOnly === '/api/projects/rename' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as {
                projectId?: string
                name?: string
              }
              if (!body.projectId || !isSafeProjectId(body.projectId)) {
                throw new Error('projectId required')
              }
              const meta = readProjectMeta(body.projectId)
              if (!meta) throw new Error(`Unknown project: ${body.projectId}`)
              const name = (body.name || '').trim()
              if (!name) throw new Error('name required')
              const next: ProjectMeta = {
                ...meta,
                name,
                updatedAt: new Date().toISOString(),
              }
              writeJson(projectMetaPath(body.projectId), next)
              bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true, project: next }))
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to rename project')
            })
          return
        }

        if (pathOnly === '/api/projects/duplicate' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as {
                projectId?: string
                activate?: boolean
              }
              if (!body.projectId || !isSafeProjectId(body.projectId)) {
                throw new Error('projectId required')
              }
              const meta = readProjectMeta(body.projectId)
              if (!meta) throw new Error(`Unknown project: ${body.projectId}`)
              const copyName = `${meta.name} copy`
              const id = uniqueProjectId(copyName)
              const now = new Date().toISOString()
              const scene = readJson<Scene>(
                projectScenePath(body.projectId),
                EMPTY_SCENE,
              )
              writeJson(projectMetaPath(id), {
                id,
                name: copyName,
                createdAt: now,
                updatedAt: now,
              } satisfies ProjectMeta)
              writeJson(projectScenePath(id), scene)
              if (body.activate !== false) setActiveProject(id)
              else bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  project: readProjectMeta(id),
                  activeId: readActive().activeId,
                  scene: readScene(),
                  revision,
                }),
              )
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to duplicate project')
            })
          return
        }

        if (pathOnly === '/api/projects/delete' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as { projectId?: string }
              if (!body.projectId || !isSafeProjectId(body.projectId)) {
                throw new Error('projectId required')
              }
              const ids = listProjectIds()
              if (!ids.includes(body.projectId)) {
                throw new Error(`Unknown project: ${body.projectId}`)
              }
              if (ids.length <= 1) {
                throw new Error('Cannot delete the last project')
              }
              const active = readActive()
              const wasActive = active.activeId === body.projectId
              fs.rmSync(projectDir(body.projectId), {
                recursive: true,
                force: true,
              })
              const remaining = listProjectIds()
              const recents = active.recents.filter(
                (id) => id !== body.projectId && remaining.includes(id),
              )
              const nextActive = wasActive
                ? (recents[0] ?? remaining[0]!)
                : active.activeId
              writeActive({
                activeId: nextActive,
                recents: wasActive
                  ? [
                      nextActive,
                      ...recents.filter((id) => id !== nextActive),
                    ].slice(0, 8)
                  : recents,
              })
              if (wasActive) {
                touchProject(nextActive)
                watchActiveScene()
                bump()
              }
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  deletedId: body.projectId,
                  activeId: readActive().activeId,
                  scene: readScene(),
                  revision,
                }),
              )
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to delete project')
            })
          return
        }

        if (pathOnly === '/api/scene/revision' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({ revision, activeId: readActive().activeId }),
          )
          return
        }

        if (pathOnly === '/api/scene/mutate' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data) as
                | SceneMutation
                | SceneMutation[]
                | {
                    mutations: SceneMutation | SceneMutation[]
                    agentId?: string
                  }
              try {
                protocolApi?.guardMutate(req, body as { agentId?: string })
              } catch (err) {
                res.statusCode = 403
                res.end(err instanceof Error ? err.message : 'Forbidden')
                return
              }
              const mutations =
                body && typeof body === 'object' && 'mutations' in body
                  ? body.mutations
                  : (body as SceneMutation | SceneMutation[])
              const nextScene = applyMutations(readScene(), mutations)
              writeScene(nextScene)
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  revision,
                  scene: nextScene,
                  activeId: readActive().activeId,
                }),
              )
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Mutation failed')
            })
          return
        }

        if (pathOnly === '/api/scene' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('X-Scene-Revision', String(revision))
          res.setHeader('X-Active-Project', readActive().activeId)
          res.end(JSON.stringify(readScene()))
          return
        }

        if (pathOnly === '/api/scene' && req.method === 'PUT') {
          void readBody(req)
            .then((data) => {
              const scene = JSON.parse(data) as Scene
              if (scene.version !== 1 || !Array.isArray(scene.screens)) {
                throw new Error('Invalid scene')
              }
              writeScene(scene)
              res.statusCode = 204
              res.end()
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Invalid scene')
            })
          return
        }

        next()
      })
    },
  }
}
