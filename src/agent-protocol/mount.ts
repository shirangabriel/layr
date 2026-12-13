import type { ServerResponse } from 'node:http'
import type { Connect, ViteDevServer } from 'vite'
import * as z from 'zod'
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
  getCommentCrop,
  heartbeatController,
  listCommands,
  listComments,
  protocolPaths,
  readSelection,
  refreshController,
  releaseController,
  reopenComment,
  resolveComment,
  writeSelection,
  type ProtocolPaths,
} from './store.js'
import { PROTOCOL_VERSION } from './types.js'
import type { Selection } from '../scene/types.js'

const MAX_CROP_BYTES = 3_000_000
const coordinate = z.number().nonnegative()
const feedbackInput = z.object({
  screenId: z.string().min(1),
  body: z.string().trim().min(1).max(4000),
  crop: z.string().max(MAX_CROP_BYTES).regex(/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/),
  feedback: z.object({
    projectId: z.string().min(1),
    state: z.string().min(1),
    layout: z.enum(['mobile:portrait', 'mobile:landscape', 'web:portrait', 'web:landscape', 'desktop:portrait', 'desktop:landscape']),
    fullLength: z.boolean(),
    nodeIds: z.array(z.string().min(1)),
    shape: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('point'), x: coordinate, y: coordinate }),
      z.object({ kind: z.literal('rect'), x: coordinate, y: coordinate, width: z.number().positive(), height: z.number().positive() }),
    ]),
  }),
})

function readBody(req: Connect.IncomingMessage, maxLength = Infinity): Promise<string> {
  return new Promise((resolve, reject) => {
    let data: string | null = ''
    req.on('data', (chunk) => {
      if (data === null) return
      data += chunk
      if (data.length > maxLength) {
        data = null
        reject(new Error('Request is too large'))
      }
    })
    req.on('end', () => { if (data !== null) resolve(data) })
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
  getActiveProjectId?: () => string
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
          '/api/v1/feedback',
          '/api/v1/events',
          '/api/v1/catalog',
          '/api/v1/lint',
          '/api/v1/screens/:screenId/render.png',
          '/api/v1/render.png',
          '/api/v1/preview/link',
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

    if (pathOnly === '/api/v1/feedback' || pathOnly === '/api/v1/feedback/send') {
      const projectId = opts.getActiveProjectId?.()
      const items = () => listComments(paths).filter((comment) => comment.feedback?.projectId === projectId && comment.feedback)
      const latestBatch = () => listCommands(paths).find((command) => command.feedbackBatch?.projectId === projectId && command.feedbackBatch && command.status !== 'cancelled')
      if (pathOnly === '/api/v1/feedback' && req.method === 'GET') {
        const all = new URL(url, 'http://local').searchParams.get('scope') === 'all'
        const batch = latestBatch()
        const ids = new Set(batch?.feedbackBatch?.commentIds)
        sendJson(res, 200, { projectId, batchId: batch?.id ?? null, items: all ? items() : items().filter((comment) => comment.status === 'open' && ids.has(comment.id)) })
        return
      }
      if (req.method === 'POST') {
        void readBody(req, MAX_CROP_BYTES + 100_000).then((data) => {
          const input: unknown = JSON.parse(data || '{}')
          const requireProject = (expected: string) => {
            if (!projectId || expected !== projectId || expected !== opts.getActiveProjectId?.()) {
              throw new Error('The active project changed. Open the feedback in its project and retry.')
            }
          }
          if (pathOnly.endsWith('/send')) {
            requireProject(z.object({ projectId: z.string() }).parse(input).projectId)
            const commentIds = items().filter((comment) => comment.status === 'open').map((comment) => comment.id)
            if (!commentIds.length) throw new Error('There are no open feedback pins to send.')
            const previous = latestBatch()
            const sameBatch = previous && (previous.status === 'pending' || previous.status === 'running') &&
              JSON.stringify(previous.feedbackBatch?.commentIds) === JSON.stringify(commentIds)
            const command = sameBatch ? previous : enqueueCommand(paths, {
              prompt: 'Review the open feedback pins in this batch. Fetch their annotated crops and resolve each pin with a short reply after fixing it.',
              selection: null,
              feedbackBatch: { projectId: projectId!, commentIds },
            })
            sendJson(res, sameBatch ? 200 : 201, { command })
            return
          }
          const { screenId, body, feedback, crop } = feedbackInput.parse(input)
          requireProject(feedback.projectId)
          const elementId = feedback.shape.kind === 'point' ? feedback.nodeIds[0] : undefined
          const target = elementId
            ? { kind: 'element' as const, screenId, elementId, x: feedback.shape.x, y: feedback.shape.y }
            : { kind: 'screen' as const, screenId, x: feedback.shape.x, y: feedback.shape.y }
          const png = Buffer.from(crop, 'base64')
          if (png.length < 24 || png.toString('hex', 0, 8) !== '89504e470d0a1a0a') throw new Error('Feedback crop must be a PNG')
          const comment = addComment(paths, { target, body, feedback, crop: png, author: { kind: 'user' } })
          sendJson(res, 201, { comment })
        }).catch((err) => sendError(res, err))
        return
      }
    }

    const cropMatch = pathOnly.match(/^\/api\/v1\/feedback\/([^/]+)\/crop\.png$/)
    if (cropMatch && req.method === 'GET') {
      const id = cropMatch[1]!
      const comment = listComments(paths).find((item) => item.id === id && item.feedback?.projectId === opts.getActiveProjectId?.())
      const crop = comment && getCommentCrop(paths, id)
      if (!crop) {
        sendJson(res, 404, { error: 'Feedback crop not found' })
        return
      }
      res.setHeader('Content-Type', 'image/png')
      res.end(crop)
      return
    }

    if (pathOnly === '/api/v1/comments' && req.method === 'GET') {
      const activeProject = opts.getActiveProjectId?.()
      sendJson(res, 200, { items: listComments(paths).filter((item) => !item.feedback || item.feedback.projectId === activeProject) })
      return
    }

    if (pathOnly === '/api/v1/comments' && req.method === 'POST') {
      void readBody(req)
        .then((data) => {
          const body = JSON.parse(data || '{}') as Parameters<
            typeof addComment
          >[1]
          const { target, author, status, body: message } = body
          const comment = addComment(paths, { target, author, status, body: message })
          sendJson(res, 201, { ok: true, comment })
        })
        .catch((err) => sendError(res, err))
      return
    }

    const resolveMatch = pathOnly.match(/^\/api\/v1\/comments\/([^/]+)\/(resolve|reopen)$/)
    if (resolveMatch && req.method === 'POST') {
      const commentId = decodeURIComponent(resolveMatch[1]!)
      void readBody(req)
        .then((data) => {
          const body = z.object({ agentId: z.string().optional(), reply: z.string().trim().min(1).max(4000).optional() }).parse(JSON.parse(data || '{}'))
          const agentId = agentIdFrom(req, body)
          const existing = listComments(paths).find((comment) => comment.id === commentId)
          if (existing?.feedback && existing.feedback.projectId !== opts.getActiveProjectId?.()) throw new Error('Feedback belongs to another project')
          if (existing?.feedback && resolveMatch[2] === 'resolve' && !body.reply) throw new Error('A reply is required to resolve feedback')
          const comment = resolveMatch[2] === 'reopen'
            ? reopenComment(paths, commentId)
            : resolveComment(paths, commentId, agentId, body.reply)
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
