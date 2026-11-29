#!/usr/bin/env node
/**
 * Layr MCP server — thin adapter over Agent Protocol v1.
 * Requires the canvas dev server (`npm run dev`).
 *
 * Env:
 *   LAYR_URL          default http://localhost:5173
 *   LAYR_AGENT_ID     default layr-mcp-<pid>
 *   LAYR_AGENT_NAME   default "Layr MCP"
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as z from 'zod'
import { layrFetch, loadConfig, type LayrConfig } from './http.js'

const config = loadConfig()
let heartbeatTimer: ReturnType<typeof setInterval> | null = null

function textResult(data: unknown, isError = false) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
      },
    ],
    isError,
  }
}

async function safe<T>(fn: () => Promise<T>) {
  try {
    return textResult(await fn())
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return textResult({ error: message }, true)
  }
}

function startHeartbeat(cfg: LayrConfig) {
  stopHeartbeat()
  heartbeatTimer = setInterval(() => {
    void layrFetch(cfg, '/api/v1/controller/heartbeat', {
      method: 'POST',
      body: JSON.stringify({ agentId: cfg.agentId }),
    }).catch((err: Error) => {
      console.error('[layr-mcp] heartbeat failed:', err.message)
    })
  }, 25_000)
}

function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer)
    heartbeatTimer = null
  }
}

const selectionSchema = z.union([
  z.null(),
  z.object({
    kind: z.literal('screen'),
    screenId: z.string(),
  }),
  z.object({
    kind: z.literal('element'),
    screenId: z.string(),
    elementId: z.string(),
  }),
])

const commentTargetSchema = z.union([
  z.object({
    kind: z.literal('screen'),
    screenId: z.string(),
    x: z.number().optional(),
    y: z.number().optional(),
  }),
  z.object({
    kind: z.literal('element'),
    screenId: z.string(),
    elementId: z.string(),
    x: z.number().optional(),
    y: z.number().optional(),
  }),
])

/** Layr's agent guide (design rules + protocol), sent to every MCP client on connect. */
function loadInstructions(): string | undefined {
  const guide = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../AGENTS.md')
  try {
    return fs.readFileSync(guide, 'utf8')
  } catch {
    return undefined
  }
}

function createServer(): McpServer {
  const server = new McpServer(
    { name: 'layr', version: '0.1.0' },
    { instructions: loadInstructions() },
  )

  server.registerTool(
    'layr_acquire_controller',
    {
      description:
        'Acquire the single-controller lease for Layr. Call before claim/mutate. Starts heartbeats.',
      inputSchema: {
        name: z.string().optional().describe('Display name for this agent'),
        capabilities: z.array(z.string()).optional(),
      },
    },
    async ({ name, capabilities }) =>
      safe(async () => {
        const body = await layrFetch(config, '/api/v1/controller/acquire', {
          method: 'POST',
          body: JSON.stringify({
            agentId: config.agentId,
            name: name || config.agentName,
            capabilities: capabilities ?? ['mutate', 'comments'],
          }),
        })
        startHeartbeat(config)
        return body
      }),
  )

  server.registerTool(
    'layr_heartbeat_controller',
    {
      description: 'Renew the controller lease (also auto-sent after acquire).',
    },
    async () =>
      safe(() =>
        layrFetch(config, '/api/v1/controller/heartbeat', {
          method: 'POST',
          body: JSON.stringify({ agentId: config.agentId }),
        }),
      ),
  )

  server.registerTool(
    'layr_release_controller',
    {
      description: 'Release the controller lease and stop heartbeats.',
      inputSchema: {
        force: z
          .boolean()
          .optional()
          .describe('Force-release even if held by another agent'),
      },
    },
    async ({ force }) =>
      safe(async () => {
        const body = await layrFetch(config, '/api/v1/controller/release', {
          method: 'POST',
          body: JSON.stringify({
            agentId: config.agentId,
            force: force === true,
          }),
        })
        stopHeartbeat()
        return body
      }),
  )

  server.registerTool(
    'layr_get_controller',
    {
      description: 'Get the current controller lease holder (or null).',
    },
    async () => safe(() => layrFetch(config, '/api/v1/controller')),
  )

  server.registerTool(
    'layr_set_fidelity',
    {
      description:
        'Switch the active project between "wireframe" (rough sketch: structure and flow) and "hifi" (rendered with the chosen design system). Same screen JSON either way; this only changes how Layr draws it.',
      inputSchema: {
        fidelity: z.enum(['wireframe', 'hifi']),
      },
    },
    async ({ fidelity }) =>
      safe(() =>
        layrFetch(config, '/api/projects/fidelity', {
          method: 'POST',
          body: JSON.stringify({ fidelity }),
        }),
      ),
  )

  server.registerTool(
    'layr_get_selection',
    {
      description: 'Get the canvas selection (what "this" / "it" refers to).',
    },
    async () => safe(() => layrFetch(config, '/api/v1/selection')),
  )

  server.registerTool(
    'layr_set_selection',
    {
      description: 'Set the canvas selection (screen, element, or clear with null).',
      inputSchema: {
        selection: selectionSchema,
      },
    },
    async ({ selection }) =>
      safe(() =>
        layrFetch(config, '/api/v1/selection', {
          method: 'POST',
          body: JSON.stringify({ selection: selection ?? null }),
        }),
      ),
  )

  server.registerTool(
    'layr_get_scene',
    {
      description: 'Get the active project scene JSON.',
    },
    async () => safe(() => layrFetch(config, '/api/scene')),
  )

  server.registerTool(
    'layr_list_commands',
    {
      description: 'List agent commands. Optionally filter by status.',
      inputSchema: {
        status: z
          .enum(['pending', 'running', 'done', 'failed', 'cancelled'])
          .optional(),
      },
    },
    async ({ status }) =>
      safe(() => {
        const q = status ? `?status=${encodeURIComponent(status)}` : ''
        return layrFetch(config, `/api/v1/commands${q}`)
      }),
  )

  server.registerTool(
    'layr_claim_command',
    {
      description:
        'Claim the next pending command (or a specific id). Requires controller lease.',
      inputSchema: {
        commandId: z.string().optional(),
      },
    },
    async ({ commandId }) =>
      safe(() =>
        layrFetch(config, '/api/v1/commands/claim', {
          method: 'POST',
          body: JSON.stringify({
            agentId: config.agentId,
            commandId,
          }),
        }),
      ),
  )

  server.registerTool(
    'layr_complete_command',
    {
      description: 'Mark a claimed command done.',
      inputSchema: {
        commandId: z.string(),
        summary: z.string().optional(),
      },
    },
    async ({ commandId, summary }) =>
      safe(() =>
        layrFetch(
          config,
          `/api/v1/commands/${encodeURIComponent(commandId)}/complete`,
          {
            method: 'POST',
            body: JSON.stringify({
              agentId: config.agentId,
              summary,
            }),
          },
        ),
      ),
  )

  server.registerTool(
    'layr_fail_command',
    {
      description: 'Mark a claimed command failed.',
      inputSchema: {
        commandId: z.string(),
        error: z.string().optional(),
      },
    },
    async ({ commandId, error }) =>
      safe(() =>
        layrFetch(
          config,
          `/api/v1/commands/${encodeURIComponent(commandId)}/fail`,
          {
            method: 'POST',
            body: JSON.stringify({
              agentId: config.agentId,
              error,
            }),
          },
        ),
      ),
  )

  server.registerTool(
    'layr_mutate_scene',
    {
      description:
        'Apply scene mutation(s) to the active project. Requires controller when a lease is held. Screen content (preferred, scene v2 layout tree): replaceTree {screenId, root (node with inline children)}, addNode {screenId, parentId, node, index?}, updateNode {screenId, nodeId, props}, moveNode {screenId, nodeId, parentId, index?}, removeNode {screenId, nodeId}. Screens/pages: addScreen, updateScreen, removeScreen, addPage, updatePage, removePage, reorderPages, setActivePage, replaceScene. Legacy absolute elements: addElement, updateElement, removeElement. Canvas shows activePageId only; get_scene returns all pages.',
      inputSchema: {
        mutations: z
          .any()
          .describe(
            'One mutation object or an array of mutations (addScreen, setActivePage, addPage, …)',
          ),
      },
    },
    async ({ mutations }) =>
      safe(() =>
        layrFetch(config, '/api/scene/mutate', {
          method: 'POST',
          body: JSON.stringify({
            mutations,
            agentId: config.agentId,
          }),
        }),
      ),
  )

  server.registerTool(
    'layr_list_comments',
    {
      description: 'List canvas comments.',
    },
    async () => safe(() => layrFetch(config, '/api/v1/comments')),
  )

  server.registerTool(
    'layr_add_comment',
    {
      description: 'Add a comment pinned to a screen or element.',
      inputSchema: {
        target: commentTargetSchema,
        body: z.string(),
      },
    },
    async ({ target, body }) =>
      safe(() =>
        layrFetch(config, '/api/v1/comments', {
          method: 'POST',
          body: JSON.stringify({
            target,
            body,
            author: { kind: 'agent', id: config.agentId, name: config.agentName },
          }),
        }),
      ),
  )

  server.registerTool(
    'layr_resolve_comment',
    {
      description: 'Resolve a comment after fixing the issue.',
      inputSchema: {
        commentId: z.string(),
      },
    },
    async ({ commentId }) =>
      safe(() =>
        layrFetch(
          config,
          `/api/v1/comments/${encodeURIComponent(commentId)}/resolve`,
          {
            method: 'POST',
            body: JSON.stringify({ agentId: config.agentId }),
          },
        ),
      ),
  )

  return server
}

async function main() {
  console.error(
    `[layr-mcp] starting → ${config.baseUrl} as ${config.agentName} (${config.agentId})`,
  )
  const server = createServer()
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error('[layr-mcp] ready on stdio')
}

main().catch((err) => {
  console.error('[layr-mcp] fatal:', err)
  process.exit(1)
})
