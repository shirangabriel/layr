import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Connect, Plugin } from 'vite'

const root = path.dirname(fileURLToPath(import.meta.url))
const SELECTION_PATH = path.resolve(root, 'src/scene/selection.json')
const COMMAND_PATH = path.resolve(root, 'src/scene/pending-command.json')

function writeJson(filePath: string, body: unknown) {
  fs.writeFileSync(filePath, `${JSON.stringify(body, null, 2)}\n`, 'utf8')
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

/** Syncs canvas selection + pending agent commands to scene JSON files. */
export function selectionSyncPlugin(): Plugin {
  return {
    name: 'selection-sync',
    configureServer(server) {
      if (!fs.existsSync(SELECTION_PATH)) writeJson(SELECTION_PATH, null)
      if (!fs.existsSync(COMMAND_PATH)) {
        writeJson(COMMAND_PATH, { status: 'idle' })
      }

      server.middlewares.use('/api/selection', jsonApi(SELECTION_PATH, null))
      server.middlewares.use(
        '/api/command',
        jsonApi(COMMAND_PATH, { status: 'idle' }),
      )
    },
  }
}
