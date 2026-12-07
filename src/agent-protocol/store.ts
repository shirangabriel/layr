import fs from 'node:fs'
import path from 'node:path'
import type { Selection } from '../scene/types.js'
import { newId } from './ids.js'
import { publishEvent } from './sse.js'
import type {
  AgentCommand,
  Comment,
  CommentsState,
  CommandsState,
  ControllerHolder,
  ControllerState,
  LegacyPendingCommand,
} from './types.js'

const DEFAULT_LEASE_MS = 60_000
const MAX_COMMANDS = 100
const MAX_COMMENTS = 200

export interface ProtocolPaths {
  root: string
  selection: string
  legacyCommand: string
  commands: string
  controller: string
  comments: string
}

/**
 * Protocol file locations under the consumer workspace (`.layr/state/`).
 * Prefer `protocolPathsFromWorkspace`; the string overload keeps older call sites working.
 */
export function protocolPaths(
  workspaceOrPkgRoot: string,
  explicit?: {
    stateDir: string
    selection: string
    legacyCommand: string
    commands: string
    controller: string
    comments: string
  },
): ProtocolPaths {
  if (explicit) {
    return {
      root: explicit.stateDir,
      selection: explicit.selection,
      legacyCommand: explicit.legacyCommand,
      commands: explicit.commands,
      controller: explicit.controller,
      comments: explicit.comments,
    }
  }
  // Default: `.layr/state` under the given root (workspace).
  const stateDir = path.resolve(workspaceOrPkgRoot, '.layr/state')
  return {
    root: stateDir,
    selection: path.join(stateDir, 'selection.json'),
    legacyCommand: path.join(stateDir, 'pending-command.json'),
    commands: path.join(stateDir, 'commands.json'),
    controller: path.join(stateDir, 'controller.json'),
    comments: path.join(stateDir, 'comments.json'),
  }
}

function writeJson(filePath: string, body: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(body, null, 2)}\n`, 'utf8')
}

function readJson<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T
  } catch {
    return fallback
  }
}

const emptyCommands = (): CommandsState => ({ version: 1, items: [] })
const emptyComments = (): CommentsState => ({ version: 1, items: [] })
const emptyController = (): ControllerState => ({
  version: 1,
  leaseMs: DEFAULT_LEASE_MS,
  holder: null,
})

export function ensureProtocolState(paths: ProtocolPaths) {
  fs.mkdirSync(paths.root, { recursive: true })
  if (!fs.existsSync(paths.commands)) writeJson(paths.commands, emptyCommands())
  if (!fs.existsSync(paths.controller))
    writeJson(paths.controller, emptyController())
  if (!fs.existsSync(paths.comments)) writeJson(paths.comments, emptyComments())
  if (!fs.existsSync(paths.selection)) writeJson(paths.selection, null)
  if (!fs.existsSync(paths.legacyCommand)) {
    writeJson(paths.legacyCommand, {
      status: 'idle',
      prompt: '',
      selection: null,
      at: null,
    } satisfies LegacyPendingCommand)
  }
}

export function readSelection(paths: ProtocolPaths): Selection {
  return readJson<Selection>(paths.selection, null)
}

export function writeSelection(paths: ProtocolPaths, selection: Selection) {
  writeJson(paths.selection, selection)
  publishEvent({
    type: 'selection',
    at: new Date().toISOString(),
    data: selection,
  })
}

function readCommands(paths: ProtocolPaths): CommandsState {
  const state = readJson(paths.commands, emptyCommands())
  if (!Array.isArray(state.items)) return emptyCommands()
  return { version: 1, items: state.items }
}

function writeCommands(paths: ProtocolPaths, state: CommandsState) {
  writeJson(paths.commands, state)
}

function syncLegacyCommand(paths: ProtocolPaths, cmd: AgentCommand | null) {
  if (!cmd) {
    writeJson(paths.legacyCommand, {
      status: 'idle',
      prompt: '',
      selection: null,
      at: null,
    } satisfies LegacyPendingCommand)
    return
  }
  const legacyStatus: LegacyPendingCommand['status'] =
    cmd.status === 'pending' || cmd.status === 'running'
      ? 'pending'
      : cmd.status === 'failed'
        ? 'error'
        : cmd.status === 'done'
          ? 'done'
          : 'idle'
  writeJson(paths.legacyCommand, {
    status: legacyStatus,
    prompt: cmd.prompt,
    selection: cmd.selection,
    at: cmd.createdAt,
    doneAt: cmd.completedAt ?? null,
    commandId: cmd.id,
  } satisfies LegacyPendingCommand)
}

export function listCommands(paths: ProtocolPaths): AgentCommand[] {
  return readCommands(paths).items
}

export function enqueueCommand(
  paths: ProtocolPaths,
  input: {
    prompt: string
    selection: Selection
    commentId?: string | null
    feedbackBatch?: AgentCommand['feedbackBatch']
  },
): AgentCommand {
  const prompt = input.prompt.trim()
  if (!prompt) throw new Error('prompt required')

  const cmd: AgentCommand = {
    id: newId('cmd'),
    status: 'pending',
    prompt,
    selection: input.selection ?? null,
    commentId: input.commentId ?? null,
    ...(input.feedbackBatch && { feedbackBatch: input.feedbackBatch }),
    createdAt: new Date().toISOString(),
    claimedBy: null,
    claimedAt: null,
    completedAt: null,
    result: null,
  }

  const state = readCommands(paths)
  state.items = [cmd, ...state.items].slice(0, MAX_COMMANDS)
  writeCommands(paths, state)
  syncLegacyCommand(paths, cmd)
  publishEvent({
    type: 'command',
    at: new Date().toISOString(),
    data: cmd,
  })
  return cmd
}

export function getCommand(
  paths: ProtocolPaths,
  id: string,
): AgentCommand | null {
  return readCommands(paths).items.find((c) => c.id === id) ?? null
}

function updateCommand(
  paths: ProtocolPaths,
  id: string,
  patch: Partial<AgentCommand>,
): AgentCommand {
  const state = readCommands(paths)
  const idx = state.items.findIndex((c) => c.id === id)
  if (idx < 0) throw new Error(`Unknown command: ${id}`)
  const next = { ...state.items[idx]!, ...patch }
  state.items[idx] = next
  writeCommands(paths, state)
  if (next.status === 'pending' || next.status === 'running') {
    syncLegacyCommand(paths, next)
  } else if (next.status === 'done' || next.status === 'failed') {
    syncLegacyCommand(paths, next)
  }
  publishEvent({
    type: 'command',
    at: new Date().toISOString(),
    data: next,
  })
  return next
}

export function claimCommand(
  paths: ProtocolPaths,
  commandId: string | undefined,
  agentId: string,
): AgentCommand {
  if (!agentId) throw new Error('agentId required')
  requireController(paths, agentId)

  const state = readCommands(paths)
  const target =
    (commandId
      ? state.items.find((c) => c.id === commandId)
      : state.items.find((c) => c.status === 'pending')) ?? null

  if (!target) throw new Error('No pending command to claim')
  if (target.status !== 'pending') {
    throw new Error(`Command ${target.id} is ${target.status}`)
  }

  return updateCommand(paths, target.id, {
    status: 'running',
    claimedBy: agentId,
    claimedAt: new Date().toISOString(),
  })
}

export function completeCommand(
  paths: ProtocolPaths,
  commandId: string,
  agentId: string,
  result?: { summary?: string; error?: string },
  failed = false,
): AgentCommand {
  if (!agentId) throw new Error('agentId required')
  requireController(paths, agentId)

  const cmd = getCommand(paths, commandId)
  if (!cmd) throw new Error(`Unknown command: ${commandId}`)
  if (cmd.claimedBy && cmd.claimedBy !== agentId) {
    throw new Error('Command claimed by another agent')
  }

  return updateCommand(paths, commandId, {
    status: failed ? 'failed' : 'done',
    completedAt: new Date().toISOString(),
    result: result ?? null,
  })
}

function readController(paths: ProtocolPaths): ControllerState {
  const state = readJson(paths.controller, emptyController())
  return {
    version: 1,
    leaseMs:
      typeof state.leaseMs === 'number' && state.leaseMs > 0
        ? state.leaseMs
        : DEFAULT_LEASE_MS,
    holder: state.holder ?? null,
  }
}

function writeController(paths: ProtocolPaths, state: ControllerState) {
  writeJson(paths.controller, state)
  publishEvent({
    type: 'controller',
    at: new Date().toISOString(),
    data: state.holder,
  })
}

/** Drop expired lease; returns current holder or null. */
export function refreshController(paths: ProtocolPaths): ControllerHolder | null {
  const state = readController(paths)
  if (!state.holder) return null
  if (Date.parse(state.holder.expiresAt) <= Date.now()) {
    writeController(paths, { ...state, holder: null })
    return null
  }
  return state.holder
}

export function getController(paths: ProtocolPaths): ControllerState {
  const holder = refreshController(paths)
  const state = readController(paths)
  return { ...state, holder }
}

export function acquireController(
  paths: ProtocolPaths,
  input: { agentId: string; name?: string; capabilities?: string[] },
): ControllerHolder {
  const agentId = input.agentId?.trim()
  if (!agentId) throw new Error('agentId required')

  const state = readController(paths)
  const current = refreshController(paths)
  if (current && current.agentId !== agentId) {
    throw new Error(`Controller held by ${current.name} (${current.agentId})`)
  }

  const now = Date.now()
  const holder: ControllerHolder = {
    agentId,
    name: (input.name || agentId).trim() || agentId,
    capabilities: input.capabilities ?? [],
    acquiredAt: current?.acquiredAt ?? new Date(now).toISOString(),
    expiresAt: new Date(now + state.leaseMs).toISOString(),
  }
  writeController(paths, { ...state, holder })
  return holder
}

export function heartbeatController(
  paths: ProtocolPaths,
  agentId: string,
): ControllerHolder {
  if (!agentId) throw new Error('agentId required')
  const state = readController(paths)
  const current = refreshController(paths)
  if (!current || current.agentId !== agentId) {
    throw new Error('Not the active controller')
  }
  const holder: ControllerHolder = {
    ...current,
    expiresAt: new Date(Date.now() + state.leaseMs).toISOString(),
  }
  writeController(paths, { ...state, holder })
  return holder
}

export function releaseController(
  paths: ProtocolPaths,
  opts: { agentId?: string; force?: boolean } = {},
): void {
  const state = readController(paths)
  const current = refreshController(paths)
  if (!current) return
  if (!opts.force && opts.agentId && current.agentId !== opts.agentId) {
    throw new Error('Not the active controller')
  }
  writeController(paths, { ...state, holder: null })
}

export function requireController(paths: ProtocolPaths, agentId: string) {
  const holder = refreshController(paths)
  if (!holder) {
    throw new Error('No active controller — call POST /api/v1/controller/acquire')
  }
  if (holder.agentId !== agentId) {
    throw new Error(`Controller held by ${holder.name} (${holder.agentId})`)
  }
}

/** Agent mutations must match the lease holder when a lease is active. */
export function assertAgentMayMutate(
  paths: ProtocolPaths,
  agentId: string | undefined,
) {
  if (!agentId) return
  const holder = refreshController(paths)
  if (!holder) return
  if (holder.agentId !== agentId) {
    throw new Error(`Controller held by ${holder.name} (${holder.agentId})`)
  }
}

function readComments(paths: ProtocolPaths): CommentsState {
  const state = readJson(paths.comments, emptyComments())
  if (!Array.isArray(state.items)) return emptyComments()
  return { version: 1, items: state.items }
}

export function listComments(paths: ProtocolPaths): Comment[] {
  return readComments(paths).items
}

function commentCropPath(paths: ProtocolPaths, id: string) {
  return path.join(paths.root, 'feedback-crops', `${id}.png`)
}

export function getCommentCrop(paths: ProtocolPaths, id: string) {
  try {
    return fs.readFileSync(commentCropPath(paths, id))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
    return undefined
  }
}

export function addComment(
  paths: ProtocolPaths,
  input: Omit<Comment, 'id' | 'createdAt' | 'status'> & {
    status?: Comment['status']
    crop?: Buffer
  },
): Comment {
  const body = input.body?.trim()
  if (!body) throw new Error('body required')
  if (!input.target) throw new Error('target required')

  const comment: Comment = {
    id: newId('cmt'),
    target: input.target,
    body,
    author: input.author ?? { kind: 'user' },
    status: input.status ?? 'open',
    createdAt: new Date().toISOString(),
    resolvedAt: null,
    resolvedBy: null,
    ...(input.feedback && { feedback: input.feedback }),
  }

  const state = readComments(paths)
  let ordinaryComments = 0
  state.items = [comment, ...state.items].filter((item) => item.feedback || ++ordinaryComments <= MAX_COMMENTS)
  const cropFile = input.crop && commentCropPath(paths, comment.id)
  if (cropFile) {
    fs.mkdirSync(path.dirname(cropFile), { recursive: true })
    fs.writeFileSync(cropFile, input.crop!)
  }
  try {
    writeJson(paths.comments, state)
  } catch (err) {
    if (cropFile) fs.rmSync(cropFile, { force: true })
    throw err
  }
  publishEvent({
    type: 'comment',
    at: new Date().toISOString(),
    data: comment,
  })
  return comment
}

export function resolveComment(
  paths: ProtocolPaths,
  commentId: string,
  agentId?: string,
  reply?: string,
): Comment {
  return updateCommentStatus(paths, commentId, { status: 'resolved', resolvedAt: new Date().toISOString(), resolvedBy: agentId ?? null, ...(reply && { reply }) })
}

export function reopenComment(paths: ProtocolPaths, commentId: string): Comment {
  return updateCommentStatus(paths, commentId, { status: 'open', resolvedAt: null, resolvedBy: null })
}

function updateCommentStatus(paths: ProtocolPaths, commentId: string, patch: Partial<Comment>): Comment {
  const state = readComments(paths)
  const idx = state.items.findIndex((c) => c.id === commentId)
  if (idx < 0) throw new Error(`Unknown comment: ${commentId}`)
  const next: Comment = {
    ...state.items[idx]!,
    ...patch,
  }
  state.items[idx] = next
  writeJson(paths.comments, state)
  publishEvent({
    type: 'comment',
    at: new Date().toISOString(),
    data: next,
  })
  return next
}
