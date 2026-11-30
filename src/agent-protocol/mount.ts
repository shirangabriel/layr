import type { ServerResponse } from 'node:http'
import type { Connect, ViteDevServer } from 'vite'
import { addSseClient, publishEvent } from './sse.js'
import {
  acquireController,
  addComment,
  assertAgentMayMutate,
  claimCommand,
  completeCommand,
  enqueueCommand,
  ensureProtocolState,
  getController,
  heartbeatController,
  listCommands,
  listComments,
  protocolPaths,
  readSelection,
  refreshController,
  releaseController,
  resolveComment,
  writeSelection,
  type ProtocolPaths,
} from './store.js'
import { PROTOCOL_VERSION } from './types.js'
import type { Selection } from '../scene/types.js'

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

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function sendError(res: ServerResponse, err: unknown, fallback = 400) {
  const message = err instanceof Error ? err.message : String(err)
  const status =
    message.includes('held by') || message.includes('Not the active')
      ? 409
      : message.includes('No active controller')
        ? 403
        : fallback
  sendJson(res, status, { error: message })
}

function agentIdFrom(
  req: Connect.IncomingMessage,
  body?: { agentId?: string },
): string | undefined {
  const header = req.headers['x-layr-agent-id']
  if (typeof header === 'string' && header.trim()) return header.trim()
  if (body?.agentId?.trim()) return body.agentId.trim()
  return undefined
}

export type MountAgentProtocolOptions = {
  /**
   * Consumer workspace root (design data under `.layr/`).
   * @deprecated Prefer `workspacePaths` when the host already resolved them.
   */
  repoRoot?: string
  /** Explicit protocol file locations (preferred). */
  workspacePaths?: {
    stateDir: string
    selectionPath: string
    legacyCommandPath: string
    commandsPath: string
    controllerPath: string
    commentsPath: string
  }
  /** Called when an agent mutates via v1 — host should apply and bump scene. */
  onAgentMutateGuard?: (agentId: string | undefined) => void
}

export function createAgentProtocolApi(opts: MountAgentProtocolOptions): {
  paths: ProtocolPaths
  middleware: Connect.NextHandleFunction
  /** Guard for existing /api/scene/mutate */
  guardMutate: (req: Connect.IncomingMessage, body?: { agentId?: string }) => void
  publishSceneRevision: (revision: number, activeId: string) => void
} {
  const paths = opts.workspacePaths
    ? protocolPaths(opts.workspacePaths.stateDir, {
        stateDir: opts.workspacePaths.stateDir,
        selection: opts.workspacePaths.selectionPath,
        legacyCommand: opts.workspacePaths.legacyCommandPath,
        commands: opts.workspacePaths.commandsPath,
        controller: opts.workspacePaths.controllerPath,
        comments: opts.workspacePaths.commentsPath,
      })
    : protocolPaths(opts.repoRoot ?? process.cwd())
  ensureProtocolState(paths)

  const guardMutate = (
    req: Connect.IncomingMessage,
    body?: { agentId?: string },
  ) => {
    const agentId = agentIdFrom(req, body)
    assertAgentMayMutate(paths, agentId)
    opts.onAgentMutateGuard?.(agentId)
  }

  const publishSceneRevision = (revision: number, activeId: string) => {
    publishEvent({
      type: 'scene',
      at: new Date().toISOString(),
      data: { revision, activeId },
    })
  }

  const middleware: Connect.NextHandleFunction = (req, res, next) => {
    const url = req.url ?? ''
    const pathOnly = url.split('?')[0] ?? ''
    if (!pathOnly.startsWith('/api/v1')) {
      next()
      return
    }

    // Soft-expire leases on every request
    refreshController(paths)

    if (pathOnly === '/api/v1' && req.method === 'GET') {
      sendJson(res, 200, {
        protocolVersion: PROTOCOL_VERSION,
        resources: [
          '/api/v1/selection',
          '/api/v1/commands',
          '/api/v1/controller',
          '/api/v1/comments',
          '/api/v1/events',
          '/api/v1/catalog',
          '/api/v1/lint',
          '/api/v1/screens/:screenId/render.png',
          '/api/v1/render.png',
          '/api/projects/tokens',
        ],
      })
      return
    }

    if (pathOnly === '/api/v1/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      })
      res.write(
        `event: hello\ndata: ${JSON.stringify({
          type: 'hello',
          at: new Date().toISOString(),
          data: {
            protocolVersion: PROTOCOL_VERSION,
            controller: getController(paths).holder,
            selection: readSelection(paths),
          },
        })}\n\n`,
      )
      const remove = addSseClient(res)
      const keepAlive = setInterval(() => {
        try {
          res.write(': ping\n\n')
        } catch {
          clearInterval(keepAlive)
          remove()
        }
      }, 25_000)
      req.on('close', () => {
        clearInterval(keepAlive)
        remove()
      })
      return
    }

    if (pathOnly === '/api/v1/selection' && req.method === 'GET') {
      sendJson(res, 200, { selection: readSelection(paths) })
      return
    }

    if (pathOnly === '/api/v1/selection' && req.method === 'POST') {
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || 'null') as
            | Selection
            | { selection: Selection }
          const selection =
            body && typeof body === 'object' && 'selection' in body
              ? body.selection
              : (body as Selection)
          writeSelection(paths, selection ?? null)
          sendJson(res, 200, { ok: true, selection: selection ?? null })
        })
        .catch((err) => sendError(res, err))
      return
    }

    if (pathOnly === '/api/v1/commands' && req.method === 'GET') {
      const status = new URL(url, 'http://local').searchParams.get('status')
      let items = listCommands(paths)
      if (status) items = items.filter((c) => c.status === status)
      sendJson(res, 200, { items })
      return
    }

    if (pathOnly === '/api/v1/commands' && req.method === 'POST') {
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || '{}') as {
            prompt?: string
            selection?: Selection
            commentId?: string | null
          }
          const cmd = enqueueCommand(paths, {
            prompt: body.prompt ?? '',
            selection: body.selection ?? readSelection(paths),
            commentId: body.commentId,
          })
          sendJson(res, 201, { ok: true, command: cmd })
        })
        .catch((err) => sendError(res, err))
      return
    }

    if (pathOnly === '/api/v1/commands/claim' && req.method === 'POST') {
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || '{}') as {
            agentId?: string
            commandId?: string
          }
          const agentId = agentIdFrom(req, body)
          if (!agentId) throw new Error('agentId required')
          const cmd = claimCommand(paths, body.commandId, agentId)
          sendJson(res, 200, { ok: true, command: cmd })
        })
        .catch((err) => sendError(res, err))
      return
    }

    const completeMatch = pathOnly.match(
      /^\/api\/v1\/commands\/([^/]+)\/(complete|fail)$/,
    )
    if (completeMatch && req.method === 'POST') {
      const commandId = decodeURIComponent(completeMatch[1]!)
      const failed = completeMatch[2] === 'fail'
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || '{}') as {
            agentId?: string
            summary?: string
            error?: string
          }
          const agentId = agentIdFrom(req, body)
          if (!agentId) throw new Error('agentId required')
          const cmd = completeCommand(
            paths,
            commandId,
            agentId,
            { summary: body.summary, error: body.error },
            failed,
          )
          sendJson(res, 200, { ok: true, command: cmd })
        })
        .catch((err) => sendError(res, err))
      return
    }

    if (pathOnly === '/api/v1/controller' && req.method === 'GET') {
      sendJson(res, 200, getController(paths))
      return
    }

    if (pathOnly === '/api/v1/controller/acquire' && req.method === 'POST') {
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || '{}') as {
            agentId?: string
            name?: string
            capabilities?: string[]
          }
          const agentId = agentIdFrom(req, body)
          if (!agentId) throw new Error('agentId required')
          const holder = acquireController(paths, {
            agentId,
            name: body.name,
            capabilities: body.capabilities,
          })
          sendJson(res, 200, { ok: true, holder })
        })
        .catch((err) => sendError(res, err))
      return
    }

    if (pathOnly === '/api/v1/controller/heartbeat' && req.method === 'POST') {
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || '{}') as { agentId?: string }
          const agentId = agentIdFrom(req, body)
          if (!agentId) throw new Error('agentId required')
          const holder = heartbeatController(paths, agentId)
          sendJson(res, 200, { ok: true, holder })
        })
        .catch((err) => sendError(res, err))
      return
    }

    if (pathOnly === '/api/v1/controller/release' && req.method === 'POST') {
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || '{}') as {
            agentId?: string
            force?: boolean
          }
          const agentId = agentIdFrom(req, body)
          releaseController(paths, {
            agentId,
            force: body.force === true || (!agentId && body.force !== false),
          })
          sendJson(res, 200, { ok: true, holder: null })
        })
        .catch((err) => sendError(res, err))
      return
    }

    if (pathOnly === '/api/v1/comments' && req.method === 'GET') {
      sendJson(res, 200, { items: listComments(paths) })
      return
    }

    if (pathOnly === '/api/v1/comments' && req.method === 'POST') {
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || '{}') as Parameters<
            typeof addComment
          >[1]
          const comment = addComment(paths, body)
          sendJson(res, 201, { ok: true, comment })
        })
        .catch((err) => sendError(res, err))
      return
    }

    const resolveMatch = pathOnly.match(/^\/api\/v1\/comments\/([^/]+)\/resolve$/)
    if (resolveMatch && req.method === 'POST') {
      const commentId = decodeURIComponent(resolveMatch[1]!)
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || '{}') as { agentId?: string }
          const agentId = agentIdFrom(req, body)
          const comment = resolveComment(paths, commentId, agentId)
          sendJson(res, 200, { ok: true, comment })
        })
        .catch((err) => sendError(res, err))
      return
    }

    sendJson(res, 404, { error: `Unknown protocol route: ${pathOnly}` })
  }

  return { paths, middleware, guardMutate, publishSceneRevision }
}

/** Convenience: attach middleware early in Vite configureServer. */
export function mountAgentProtocol(
  server: ViteDevServer,
  opts: MountAgentProtocolOptions,
) {
  const api = createAgentProtocolApi(opts)
  server.middlewares.use(api.middleware)
  return api
}
