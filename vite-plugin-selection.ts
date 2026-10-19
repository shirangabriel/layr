import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Connect, Plugin, ViteDevServer } from 'vite'
import { applyMutations, type SceneMutation } from './src/scene/mutations.js'
import type { Scene } from './src/scene/types.js'
import { EMPTY_SCENE } from './src/scene/types.js'

const root = path.dirname(fileURLToPath(import.meta.url))
const SELECTION_PATH = path.resolve(root, 'src/scene/selection.json')
const COMMAND_PATH = path.resolve(root, 'src/scene/pending-command.json')
const SCENE_PATH = path.resolve(root, 'src/scene/scene.json')

function writeJson(filePath: string, body: unknown) {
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

function jsonApi(
  filePath: string,
  empty: unknown,
): Connect.NextHandleFunction {
  return (req, res, next) => {
    if (req.method === 'GET') {
      const raw = fs.existsSync(filePath)
        ? fs.readFileSync(filePath, 'utf8')
        : JSON.stringify(empty)
      res.setHeader('Content-Type', 'application/json')
      res.end(raw)
      return
    }

    if (req.method === 'POST') {
      void readBody(req)
        .then((data) => {
          const parsed = data ? JSON.parse(data) : empty
          writeJson(filePath, parsed)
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
  }
}

/** Syncs selection, commands, and the scene document over HTTP. */
export function selectionSyncPlugin(): Plugin {
  let revision = 1
  let serverRef: ViteDevServer | null = null

  const bump = () => {
    revision += 1
    serverRef?.ws.send({ type: 'custom', event: 'scene:update', data: { revision } })
  }

  const readScene = (): Scene => readJson(SCENE_PATH, EMPTY_SCENE)

  const writeScene = (scene: Scene) => {
    writeJson(SCENE_PATH, scene)
    bump()
  }

  return {
    name: 'selection-sync',
    configureServer(server) {
      serverRef = server

      if (!fs.existsSync(SELECTION_PATH)) writeJson(SELECTION_PATH, null)
      if (!fs.existsSync(COMMAND_PATH)) {
        writeJson(COMMAND_PATH, { status: 'idle' })
      }
      if (!fs.existsSync(SCENE_PATH)) writeJson(SCENE_PATH, EMPTY_SCENE)

      fs.watch(SCENE_PATH, { persistent: false }, () => {
        bump()
      })

      server.middlewares.use('/api/selection', jsonApi(SELECTION_PATH, null))
      server.middlewares.use(
        '/api/command',
        jsonApi(COMMAND_PATH, { status: 'idle' }),
      )

      server.middlewares.use((req, res, next) => {
        const pathOnly = req.url?.split('?')[0] ?? ''

        if (pathOnly === '/api/scene/revision' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ revision }))
          return
        }

        if (pathOnly === '/api/scene/mutate' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data) as
                | SceneMutation
                | SceneMutation[]
                | { mutations: SceneMutation | SceneMutation[] }
              const mutations =
                body && typeof body === 'object' && 'mutations' in body
                  ? body.mutations
                  : (body as SceneMutation | SceneMutation[])
              const nextScene = applyMutations(readScene(), mutations)
              writeScene(nextScene)
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true, revision, scene: nextScene }))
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
