import type { Selection } from '../scene/types.js'

export const PROTOCOL_VERSION = 1 as const

export type CommandStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'cancelled'

export interface AgentCommand {
  id: string
  status: CommandStatus
  prompt: string
  selection: Selection
  commentId?: string | null
  createdAt: string
  claimedBy?: string | null
  claimedAt?: string | null
  completedAt?: string | null
  result?: { summary?: string; error?: string } | null
}

export interface CommandsState {
  version: 1
  items: AgentCommand[]
}

export interface ControllerHolder {
  agentId: string
  name: string
  capabilities: string[]
  acquiredAt: string
  expiresAt: string
}

export interface ControllerState {
  version: 1
  /** Lease duration in ms (default 60s). */
  leaseMs: number
  holder: ControllerHolder | null
}

export type CommentTarget =
  | { kind: 'screen'; screenId: string; x?: number; y?: number }
  | {
      kind: 'element'
      screenId: string
      elementId: string
      x?: number
      y?: number
    }

export type CommentStatus = 'open' | 'resolved'

export interface Comment {
  id: string
  target: CommentTarget
  body: string
  author: { kind: 'user' | 'agent'; id?: string; name?: string }
  status: CommentStatus
  createdAt: string
  resolvedAt?: string | null
  resolvedBy?: string | null
}

export interface CommentsState {
  version: 1
  items: Comment[]
}

export type ProtocolEventType =
  | 'selection'
  | 'command'
  | 'controller'
  | 'comment'
  | 'scene'
  | 'render'
  | 'hello'

export interface ProtocolEvent<T = unknown> {
  type: ProtocolEventType
  at: string
  data: T
}

/** Legacy single-file shape kept for Cursor file-bridge adapters. */
export interface LegacyPendingCommand {
  status: 'idle' | 'pending' | 'done' | 'error'
  prompt?: string
  selection?: Selection
  at?: string | null
  doneAt?: string | null
  commandId?: string
}
