import fs from 'node:fs'
import path from 'node:path'
import type { Connect, Plugin, ViteDevServer } from 'vite'
import { createAgentProtocolApi } from './src/agent-protocol/mount.js'
import {
  enqueueCommand,
  readSelection,
  writeSelection,
} from './src/agent-protocol/store.js'
import { applyMutations, type SceneMutation } from './src/scene/mutations.js'
import {
  captureLayoutFromProjection,
  createBlankMultiPlatformScreen,
  normalizeScene,
  projectScreen,
  setLayout,
} from './src/scene/platform-layout.js'
import { reflowAllRows } from './src/scene/layout.js'
import type { Scene, Selection } from './src/scene/types.js'
import { EMPTY_SCENE } from './src/scene/types.js'
import {
  normalizeProjectMeta,
  preferredActivePlatform,
  type ActiveProjectState,
  type ProjectMeta,
  type TargetPlatform,
  TARGET_PLATFORMS,
} from './src/projects/types.js'
import {
  migrateLegacyLayoutIfNeeded,
  packageRoot,
  resolveWorkspaceRoot,
  workspacePaths,
  type LayrWorkspacePaths,
} from './src/workspace.js'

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

function projectDir(ws: LayrWorkspacePaths, id: string) {
  return path.join(ws.projectsDir, id)
}

function projectMetaPath(ws: LayrWorkspacePaths, id: string) {
  return path.join(projectDir(ws, id), 'project.json')
}

function projectScenePath(ws: LayrWorkspacePaths, id: string) {
  return path.join(projectDir(ws, id), 'scene.json')
}

function listProjectIds(ws: LayrWorkspacePaths): string[] {
  if (!fs.existsSync(ws.projectsDir)) return []
  return fs
    .readdirSync(ws.projectsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && isSafeProjectId(d.name))
    .map((d) => d.name)
}

function readProjectMeta(
  ws: LayrWorkspacePaths,
  id: string,
): ProjectMeta | null {
  const p = projectMetaPath(ws, id)
  if (!fs.existsSync(p)) return null
  const raw = readJson<ProjectMeta | null>(p, null)
  return raw ? normalizeProjectMeta(raw) : null
}

function touchProject(ws: LayrWorkspacePaths, id: string) {
  const meta = readProjectMeta(ws, id)
  if (!meta) return
  writeJson(projectMetaPath(ws, id), {
    ...normalizeProjectMeta(meta),
    updatedAt: new Date().toISOString(),
  })
}

function parsePlatforms(input: unknown): TargetPlatform[] {
  if (!Array.isArray(input)) return ['mobile']
  const list = input.filter(
    (p): p is TargetPlatform =>
      typeof p === 'string' &&
      (TARGET_PLATFORMS as string[]).includes(p),
  )
  return list.length > 0 ? [...new Set(list)] : ['mobile']
}

function seedSceneForPlatforms(platforms: TargetPlatform[]): Scene {
  const active = preferredActivePlatform(platforms)
  const screen = createBlankMultiPlatformScreen({
    id: 'screen-1',
    name: 'Screen 1',
    x: 80,
    y: 80,
    platforms,
    pageId: 'page-1',
  })
  return {
    version: 1,
    pages: [{ id: 'page-1', name: 'Page 1' }],
    activePageId: 'page-1',
    screens: [projectScreen(screen, active)],
  }
}

/** Syncs selection, commands, projects, and the active scene document. */
export function selectionSyncPlugin(): Plugin {
  const pkgRoot = packageRoot()
  const ws = workspacePaths(resolveWorkspaceRoot())
  migrateLegacyLayoutIfNeeded(ws, pkgRoot)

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
    const state = readJson<ActiveProjectState>(ws.activePath, {
      activeId: '',
      recents: [],
    })
    const ids = listProjectIds(ws)
    if (!state.activeId || !ids.includes(state.activeId)) {
      const fallback = ids[0] ?? ''
      return { activeId: fallback, recents: fallback ? [fallback] : [] }
    }
    return state
  }
  readActiveRef = readActive

  const writeActive = (state: ActiveProjectState) => {
    writeJson(ws.activePath, state)
    bumpProjects()
  }

  const ensureBootstrap = () => {
    fs.mkdirSync(ws.projectsDir, { recursive: true })
    const ids = listProjectIds(ws)
    if (ids.length === 0) {
      const id = 'untitled'
      const now = new Date().toISOString()
      writeJson(projectMetaPath(ws, id), {
        id,
        name: 'Untitled',
        createdAt: now,
        updatedAt: now,
        platforms: ['mobile'],
        activePlatform: 'mobile',
      } satisfies ProjectMeta)
      writeJson(projectScenePath(ws, id), seedSceneForPlatforms(['mobile']))
      writeActive({ activeId: id, recents: [id] })
    } else if (!fs.existsSync(ws.activePath)) {
      writeActive({ activeId: ids[0]!, recents: [ids[0]!] })
    }
  }

  const activeScenePath = () => {
    const { activeId } = readActive()
    if (!activeId) throw new Error('No active project')
    return projectScenePath(ws, activeId)
  }

  const mutationContextForActive = () => {
    const { activeId } = readActive()
    const meta = activeId ? readProjectMeta(ws, activeId) : null
    const normalized = meta
      ? normalizeProjectMeta(meta)
      : {
          platforms: ['mobile'] as TargetPlatform[],
          activePlatform: 'mobile' as TargetPlatform,
        }
    return {
      platform: normalized.activePlatform,
      platforms: normalized.platforms,
    }
  }

  const readScene = (): Scene => {
    const raw = readJson(activeScenePath(), EMPTY_SCENE)
    const ctx = mutationContextForActive()
    const normalized = normalizeScene(raw, ctx.platforms)
    return {
      ...normalized,
      screens: normalized.screens.map((s) =>
        projectScreen(s, ctx.platform),
      ),
    }
  }

  const writeScene = (scene: Scene) => {
    const { activeId } = readActive()
    const ctx = mutationContextForActive()
    const normalized = normalizeScene(scene, ctx.platforms)
    writeJson(projectScenePath(ws, activeId), {
      ...normalized,
      screens: normalized.screens.map((s) =>
        projectScreen(s, ctx.platform),
      ),
    })
    touchProject(ws, activeId)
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
    if (
      !isSafeProjectId(projectId) ||
      !listProjectIds(ws).includes(projectId)
    ) {
      throw new Error(`Unknown project: ${projectId}`)
    }
    const prev = readActive()
    const recents = [
      projectId,
      ...prev.recents.filter((id) => id !== projectId),
    ].slice(0, 8)
    writeActive({ activeId: projectId, recents })
    touchProject(ws, projectId)
    watchActiveScene()
    bump()
    bumpProjects()
  }

  const uniqueProjectId = (name: string) => {
    const base = slugify(name)
    let id = base
    let n = 2
    const existing = new Set(listProjectIds(ws))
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
      console.info(
        `[layr] workspace=${ws.workspaceRoot}  data=${ws.layrDir}`,
      )
      ensureBootstrap()

      protocolApi = createAgentProtocolApi({ workspacePaths: ws })
      server.middlewares.use(protocolApi.middleware)

      if (!fs.existsSync(ws.selectionPath)) writeJson(ws.selectionPath, null)
      if (!fs.existsSync(ws.legacyCommandPath)) {
        writeJson(ws.legacyCommandPath, { status: 'idle' })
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
          const raw = fs.existsSync(ws.legacyCommandPath)
            ? fs.readFileSync(ws.legacyCommandPath, 'utf8')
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
                writeJson(ws.legacyCommandPath, parsed)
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
          const projects = listProjectIds(ws)
            .map((id) => readProjectMeta(ws, id))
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
                platforms?: TargetPlatform[]
              }
              const name = (body.name || 'Untitled').trim() || 'Untitled'
              const platforms = parsePlatforms(body.platforms)
              const activePlatform = preferredActivePlatform(platforms)
              const id = uniqueProjectId(name)
              const now = new Date().toISOString()
              writeJson(projectMetaPath(ws, id), {
                id,
                name,
                createdAt: now,
                updatedAt: now,
                platforms,
                activePlatform,
                // New projects start as sketches; flip to hi-fi when the flow is agreed.
                fidelity: 'wireframe',
              } satisfies ProjectMeta)
              writeJson(
                projectScenePath(ws, id),
                seedSceneForPlatforms(platforms),
              )
              if (body.activate !== false) setActiveProject(id)
              else bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  project: readProjectMeta(ws, id),
                  scene:
                    body.activate !== false
                      ? readScene()
                      : readJson(projectScenePath(ws, id), EMPTY_SCENE),
                  activeId: readActive().activeId,
                  revision,
                }),
              )
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to create project')
            })
          return
        }

        if (pathOnly === '/api/projects/fidelity' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as { projectId?: string; fidelity?: string }
              const projectId = body.projectId || readActive().activeId
              if (!projectId || !isSafeProjectId(projectId)) throw new Error('projectId required')
              if (body.fidelity !== 'wireframe' && body.fidelity !== 'hifi') {
                throw new Error('fidelity must be "wireframe" or "hifi"')
              }
              const meta = readProjectMeta(ws, projectId)
              if (!meta) throw new Error(`Project not found: ${projectId}`)
              writeJson(projectMetaPath(ws, projectId), {
                ...meta,
                fidelity: body.fidelity,
                updatedAt: new Date().toISOString(),
              })
              bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true, project: readProjectMeta(ws, projectId) }))
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to set fidelity')
            })
          return
        }

        if (pathOnly === '/api/projects/platform' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as {
                projectId?: string
                activePlatform?: TargetPlatform
              }
              const projectId = body.projectId || readActive().activeId
              if (!projectId || !isSafeProjectId(projectId)) {
                throw new Error('projectId required')
              }
              const meta = readProjectMeta(ws, projectId)
              if (!meta) throw new Error(`Unknown project: ${projectId}`)
              const normalized = normalizeProjectMeta(meta)
              const nextPlatform = body.activePlatform
              if (
                !nextPlatform ||
                !normalized.platforms.includes(nextPlatform)
              ) {
                throw new Error('activePlatform must be one of project platforms')
              }
              const prevPlatform = normalized.activePlatform
              const scenePath = projectScenePath(ws, projectId)
              const raw = readJson<Scene>(scenePath, EMPTY_SCENE)
              const withLayouts = normalizeScene(raw, normalized.platforms)
              // Commit current projection into previous platform layouts
              const committed = {
                ...withLayouts,
                screens: withLayouts.screens.map((s) => {
                  const captured = captureLayoutFromProjection(s, prevPlatform)
                  return setLayout(s, prevPlatform, captured)
                }),
              }
              const projected = {
                ...committed,
                // Frame sizes change per platform; re-space rows so they don't overlap.
                screens: reflowAllRows(
                  committed.screens.map((s) => projectScreen(s, nextPlatform)),
                ),
              }
              writeJson(scenePath, projected)
              writeJson(projectMetaPath(ws, projectId), {
                ...normalized,
                activePlatform: nextPlatform,
                updatedAt: new Date().toISOString(),
              })
              if (readActive().activeId === projectId) {
                bump()
              }
              bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  project: readProjectMeta(ws, projectId),
                  scene: projected,
                  revision,
                  activeId: readActive().activeId,
                }),
              )
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to switch platform')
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
              const meta = readProjectMeta(ws, body.projectId)
              if (!meta) throw new Error(`Unknown project: ${body.projectId}`)
              const name = (body.name || '').trim()
              if (!name) throw new Error('name required')
              const next: ProjectMeta = {
                ...meta,
                name,
                updatedAt: new Date().toISOString(),
              }
              writeJson(projectMetaPath(ws, body.projectId), next)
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
              const meta = readProjectMeta(ws, body.projectId)
              if (!meta) throw new Error(`Unknown project: ${body.projectId}`)
              const copyName = `${meta.name} copy`
              const id = uniqueProjectId(copyName)
              const now = new Date().toISOString()
              const scene = readJson<Scene>(
                projectScenePath(ws, body.projectId),
                EMPTY_SCENE,
              )
              const srcMeta = normalizeProjectMeta(meta)
              writeJson(projectMetaPath(ws, id), {
                id,
                name: copyName,
                createdAt: now,
                updatedAt: now,
                platforms: srcMeta.platforms,
                activePlatform: srcMeta.activePlatform,
              } satisfies ProjectMeta)
              writeJson(projectScenePath(ws, id), scene)
              if (body.activate !== false) setActiveProject(id)
              else bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  project: readProjectMeta(ws, id),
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
              const ids = listProjectIds(ws)
              if (!ids.includes(body.projectId)) {
                throw new Error(`Unknown project: ${body.projectId}`)
              }
              if (ids.length <= 1) {
                throw new Error('Cannot delete the last project')
              }
              const active = readActive()
              const wasActive = active.activeId === body.projectId
              fs.rmSync(projectDir(ws, body.projectId), {
                recursive: true,
                force: true,
              })
              const remaining = listProjectIds(ws)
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
                touchProject(ws, nextActive)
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
              const nextScene = applyMutations(
                readScene(),
                mutations,
                mutationContextForActive(),
              )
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
          const ctx = mutationContextForActive()
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('X-Scene-Revision', String(revision))
          res.setHeader('X-Active-Project', readActive().activeId)
          res.setHeader('X-Active-Platform', ctx.platform)
          res.setHeader('X-Project-Platforms', ctx.platforms.join(','))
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
              // normalizeScene (inside writeScene) migrates missing pages / pageIds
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

        // Workspace-scoped design system (agents can't write browser localStorage).
        const designSystemPath = path.join(ws.stateDir, 'design-system.json')
        if (pathOnly === '/api/design-system' && req.method === 'GET') {
          const body = readJson<{ id?: string }>(designSystemPath, {})
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ id: body.id ?? null }))
          return
        }
        if (pathOnly === '/api/design-system' && req.method === 'PUT') {
          void readBody(req)
            .then((data) => {
              const parsed = JSON.parse(data) as { id?: string | null }
              if (!parsed.id) {
                if (fs.existsSync(designSystemPath)) fs.unlinkSync(designSystemPath)
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ ok: true, id: null }))
                return
              }
              writeJson(designSystemPath, { id: parsed.id })
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true, id: parsed.id }))
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Invalid design system')
            })
          return
        }

        next()
      })
    },
  }
}
