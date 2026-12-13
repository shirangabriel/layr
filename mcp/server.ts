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
import { layrFetch, layrFetchBuffer, loadConfig, type LayrConfig } from './http.js'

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
    'layr_get_project',
    {
      description:
        'Get the active project: platforms, activePlatform, fidelity, theme (designSystem, primaryColor, font) and review (showStates, fullLength: how the canvas opens for reviewers; missing = on).',
    },
    async () =>
      safe(async () => {
        const body = (await layrFetch(config, '/api/projects')) as {
          activeId: string
          projects: { id: string }[]
        }
        return body.projects.find((p) => p.id === body.activeId) ?? { error: 'No active project' }
      }),
  )

  server.registerTool(
    'layr_set_review_view',
    {
      description:
        'Set how the canvas opens for people reviewing the active project: showStates (every screen state beside its screen) and fullLength (scrolling screens at their full height). Both default to on; null resets to the default. A reviewer can still toggle either in their own browser.',
      inputSchema: {
        showStates: z.boolean().nullable().optional(),
        fullLength: z.boolean().nullable().optional(),
      },
    },
    async (patch) =>
      safe(() =>
        layrFetch(config, '/api/projects/review', {
          method: 'POST',
          body: JSON.stringify(patch),
        }),
      ),
  )

  server.registerTool(
    'layr_set_theme',
    {
      description:
        'Set the active project\'s hi-fi look. Any subset of designSystem, primaryColor, font; null resets a field to the design-system default. Valid values are in layr_get_catalog (designSystems, fonts). Only visible in hi-fi fidelity.',
      inputSchema: {
        designSystem: z.string().nullable().optional().describe('"material", "apple" or "custom" (the project\'s tokens.json, see layr_set_tokens)'),
        primaryColor: z.string().nullable().optional().describe('#RRGGBB'),
        font: z.string().nullable().optional().describe('Google font id, e.g. "inter"; null = the system font'),
      },
    },
    async (patch) =>
      safe(() =>
        layrFetch(config, '/api/projects/theme', {
          method: 'POST',
          body: JSON.stringify(patch),
        }),
      ),
  )

  server.registerTool(
    'layr_get_tokens',
    {
      description:
        'Read the active project\'s custom design-system tokens: { tokens: <tokens.json or null>, resolved: <final merged DesignTokens> }.',
    },
    async () => safe(() => layrFetch(config, '/api/projects/tokens')),
  )

  server.registerTool(
    'layr_set_tokens',
    {
      description:
        'Write the active project\'s tokens.json for the "custom" design system (then layr_set_theme { designSystem: "custom" }). Every key optional, deep-merged onto the base pack; colours #RRGGBB. Schema: layr_get_catalog -> customTokens. Pass null to delete the file. Invalid tokens are rejected with the failing path.',
      inputSchema: {
        tokens: z
          .record(z.string(), z.unknown())
          .nullable()
          .describe('e.g. { "extends": "material", "color": { "primary": "#0B6E4F" }, "radius": { "card": 16 } }'),
      },
    },
    async ({ tokens }) =>
      safe(() =>
        layrFetch(config, '/api/projects/tokens', {
          method: 'POST',
          body: JSON.stringify({ tokens }),
        }),
      ),
  )

  server.registerTool(
    'layr_set_platform',
    {
      description: 'Switch which platform layout (mobile, web, desktop) the canvas shows and edits.',
      inputSchema: { platform: z.enum(['mobile', 'web', 'desktop']) },
    },
    async ({ platform }) =>
      safe(() =>
        layrFetch(config, '/api/projects/platform', {
          method: 'POST',
          body: JSON.stringify({ activePlatform: platform }),
        }),
      ),
  )

  server.registerTool(
    'layr_set_orientation',
    {
      description:
        'Rotate a mobile screen to portrait or landscape. Keeps status bar, home indicator and row spacing right (don\'t set width/height yourself).',
      inputSchema: {
        screenId: z.string(),
        orientation: z.enum(['portrait', 'landscape']),
      },
    },
    async ({ screenId, orientation }) =>
      safe(() =>
        layrFetch(config, '/api/scene/mutate', {
          method: 'POST',
          body: JSON.stringify({
            mutations: { op: 'setOrientation', screenId, orientation },
            agentId: config.agentId,
          }),
        }),
      ),
  )

  server.registerTool(
    'layr_set_device',
    {
      description:
        'Change the device preset of one screen, or of every screen on the active page when screenId is omitted. Device ids are in layr_get_catalog (devices) and must match the active platform.',
      inputSchema: {
        deviceId: z.string().describe('e.g. "iphone-se", "pixel-7", "web-1440"'),
        screenId: z.string().optional(),
      },
    },
    async ({ deviceId, screenId }) =>
      safe(() =>
        layrFetch(config, '/api/scene/mutate', {
          method: 'POST',
          body: JSON.stringify({
            mutations: { op: 'setDevice', deviceId, ...(screenId ? { screenId } : {}) },
            agentId: config.agentId,
          }),
        }),
      ),
  )

  server.registerTool(
    'layr_get_catalog',
    {
      description:
        'Components with their prop types, layout keys, override keys, spacing tokens, layout grids, icon names, devices, design systems, fonts and lint rules. Read once before building screens.',
    },
    async () => safe(() => layrFetch(config, '/api/v1/catalog')),
  )

  server.registerTool(
    'layr_lint',
    {
      description:
        'Check screens against the catalog and design rules (prop types, unknown icons, off-scale spacing, several primary buttons, content at the screen edge, full-width web forms, bar placement). Checks every platform and orientation. Fix errors and warnings before telling the user you are done. Mutate responses already include lint for the screens they touched.',
      inputSchema: {
        screenIds: z.array(z.string()).optional().describe('Default: every screen'),
        pageId: z.string().optional().describe('Only screens on this page'),
      },
    },
    async ({ screenIds, pageId }) =>
      safe(() => {
        const q = new URLSearchParams()
        for (const id of screenIds ?? []) q.append('screenId', id)
        if (pageId) q.set('pageId', pageId)
        const qs = q.toString()
        return layrFetch(config, `/api/v1/lint${qs ? `?${qs}` : ''}`)
      }),
  )

  const scaleSchema = z.number().int().min(1).max(3).optional().describe('Pixel ratio 1-3 (default 1)')
  const layoutSchema = z
    .string()
    .optional()
    .describe('Render this layout instead of what the canvas shows: "mobile", "mobile:landscape", "web", "desktop" (must be a platform the project targets). The user\'s view is not changed.')
  const stateSchema = z
    .string()
    .optional()
    .describe('Screen state to render ("loading", "empty"…), or "all" for the default and every state side by side')
  const fullLengthSchema = z
    .boolean()
    .optional()
    .describe('Draw each screen at its full content height (scroll regions expanded) instead of cutting it off at the device height')
  const renderResult = async (qs: string) => {
    try {
      const png = await layrFetchBuffer(config, `/api/v1/render.png?${qs}`)
      return {
        content: [{ type: 'image' as const, data: png.toString('base64'), mimeType: 'image/png' }],
      }
    } catch (err) {
      return textResult({ error: err instanceof Error ? err.message : String(err) }, true)
    }
  }

  server.registerTool(
    'layr_render_screen',
    {
      description:
        'Render one screen to a PNG so you can see it (no editor chrome). Needs the Layr canvas open in a browser, and the screen on the active page. Use it after building or changing a screen: look, then refine.',
      inputSchema: {
        screenId: z.string(),
        scale: scaleSchema,
        layout: layoutSchema,
        state: stateSchema,
        fullLength: fullLengthSchema,
      },
    },
    ({ screenId, scale, layout, state, fullLength }) => {
      const q = new URLSearchParams({ screens: screenId, scale: String(scale ?? 1) })
      if (layout) q.set('layout', layout)
      if (state) q.set('state', state)
      if (fullLength) q.set('fullLength', '1')
      return renderResult(q.toString())
    },
  )

  server.registerTool(
    'layr_render_screens',
    {
      description:
        "Render several screens side by side to one PNG, in the order given. Give screenIds, or journeyId for that journey's steps; with neither, every screen on the active page. Needs the Layr canvas open in a browser.",
      inputSchema: {
        screenIds: z.array(z.string()).optional(),
        journeyId: z.string().optional(),
        scale: scaleSchema,
        layout: layoutSchema,
        state: stateSchema,
        fullLength: fullLengthSchema,
      },
    },
    ({ screenIds, journeyId, scale, layout, state, fullLength }) => {
      const q = new URLSearchParams({ scale: String(scale ?? 1) })
      if (layout) q.set('layout', layout)
      if (state) q.set('state', state)
      if (fullLength) q.set('fullLength', '1')
      if (journeyId) q.set('journey', journeyId)
      else if (screenIds?.length) q.set('screens', screenIds.join(','))
      return renderResult(q.toString())
    },
  )

  server.registerTool(
    'layr_upload_asset',
    {
      description:
        'Upload an image file (svg, png, jpg, webp, gif; 10 MB) into the active project\'s assets. Reference it as "asset:<name>": Image.src / Avatar.src / PhotoTile.src for photos and illustrations, or any icon prop (Icon.name, Button.icon, ListItem.leading…) for a monochrome SVG glyph. Uploading the same name replaces it.',
      inputSchema: {
        path: z.string().describe('Local file path (relative to the working directory)'),
        name: z.string().optional().describe('Asset name (default: the file name, lowercased)'),
      },
    },
    async ({ path: file, name }) => {
      try {
        const abs = path.resolve(file)
        const body = fs.readFileSync(abs)
        const r = await layrFetch(config, `/api/v1/assets?name=${encodeURIComponent(name ?? path.basename(abs))}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body,
        })
        return textResult(r)
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true)
      }
    },
  )

  server.registerTool(
    'layr_list_assets',
    { description: 'List the active project\'s assets with their "asset:<name>" refs.', inputSchema: {} },
    async () => {
      try {
        return textResult(await layrFetch(config, '/api/v1/assets'))
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true)
      }
    },
  )

  server.registerTool(
    'layr_export_tokens',
    {
      description:
        'Export the active project\'s design tokens for handover, from the same resolved theme the canvas renders: "css" (custom properties) or "compose" (Jetpack Compose Color.kt, Type.kt, Shape.kt, Theme.kt). Pass outDir to write the files (relative to the working directory); otherwise their contents are returned.',
      inputSchema: {
        format: z.enum(['css', 'compose']),
        package: z.string().optional().describe('Kotlin package for compose (default com.example.ui.theme)'),
        outDir: z.string().optional(),
      },
    },
    async ({ format, package: pkg, outDir }) => {
      try {
        const q = new URLSearchParams({ format })
        if (pkg) q.set('package', pkg)
        const r = await layrFetch<{ files: Record<string, string> }>(config, `/api/v1/export/tokens?${q}`)
        if (!outDir) return textResult(r)
        const dir = path.resolve(outDir)
        fs.mkdirSync(dir, { recursive: true })
        const written = Object.entries(r.files).map(([name, text]) => {
          const file = path.join(dir, name)
          fs.writeFileSync(file, text)
          return file
        })
        return textResult({ ok: true, written })
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true)
      }
    },
  )

  server.registerTool(
    'layr_preview_link',
    {
      description:
        'Link to preview a screen on a real phone: full screen at the phone\'s size, live as the design changes, tap actions navigate, rotating shows landscape. Give the user the URL (or tell them to use the canvas\'s Device button for a QR code). Needs `layr start --lan` and a phone on the same Wi-Fi; `lan: false` means it was started without it.',
      inputSchema: {
        screenId: z.string().optional().describe('Screen to open first (default: the first journey step, else the first screen on the active page)'),
      },
    },
    async ({ screenId }) => {
      try {
        const q = screenId ? `?screenId=${encodeURIComponent(screenId)}` : ''
        return textResult(await layrFetch(config, `/api/v1/preview/link${q}`))
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true)
      }
    },
  )

  server.registerTool(
    'layr_share',
    {
      description:
        'Share the active project by link, like Figma\'s "Copy link": publishes its screens (the review export: every screen as an image, tap actions as hotspots) to the Layr share service and returns a unique URL anyone with the link can open. Sharing again updates the same link, with the scope it had unless journeyId/pageId is given. action "status" reads the link and whether it has unpublished changes (changed); it reads the current link, "stop" takes it down. Needs the canvas open in a browser and sharing set up (`layr share setup`). Ask the user before sharing: it publishes their designs to a URL.',
      inputSchema: {
        action: z.enum(['publish', 'status', 'stop']).optional().describe('Default: publish'),
        journeyId: z.string().optional().describe('Share one journey only'),
        pageId: z.string().optional().describe('Default: the active page'),
        fullLength: z.boolean().optional().describe('Screens at full content height (default true)'),
      },
    },
    async ({ action, journeyId, pageId, fullLength }) => {
      try {
        if (action === 'status') return textResult(await layrFetch(config, '/api/v1/share'))
        if (action === 'stop') return textResult(await layrFetch(config, '/api/v1/share', { method: 'DELETE' }))
        return textResult(
          await layrFetch(config, '/api/v1/share', {
            method: 'POST',
            body: JSON.stringify({ journeyId, pageId, fullLength }),
          }),
        )
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true)
      }
    },
  )

  server.registerTool(
    'layr_export_review',
    {
      description:
        'Static HTML review export for stakeholders: every screen of a journey, a page or a list, with tap actions as clickable hotspots and a print stylesheet (Print → Save as PDF: one screen per page). Self-contained file. Needs the canvas open in a browser.',
      inputSchema: {
        journeyId: z.string().optional(),
        pageId: z.string().optional().describe('Default: the active page'),
        screenIds: z.array(z.string()).optional(),
        state: z.string().optional().describe('Screen state to export (default: each screen as designed)'),
        fullLength: z.boolean().optional().describe('Show each screen at its full content height instead of the device height'),
        scale: z.number().int().min(1).max(3).optional().describe('Pixel ratio (default 2)'),
        outFile: z.string().describe('Where to write the .html (relative to the working directory)'),
      },
    },
    async ({ journeyId, pageId, screenIds, state, fullLength, scale, outFile }) => {
      try {
        const q = new URLSearchParams({ scale: String(scale ?? 2) })
        if (journeyId) q.set('journey', journeyId)
        else if (screenIds?.length) q.set('screens', screenIds.join(','))
        else if (pageId) q.set('pageId', pageId)
        if (state) q.set('state', state)
        if (fullLength) q.set('fullLength', '1')
        const html = await layrFetchBuffer(config, `/api/v1/export/review.html?${q}`)
        const file = path.resolve(outFile)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, html)
        return textResult({ ok: true, file, bytes: html.length })
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true)
      }
    },
  )

  server.registerTool(
    'layr_import_figma',
    {
      description:
        'Import a Figma file or frame into Layr: pages → pages, top-level frames → screens, auto layout → Stacks, kit components → catalog components, prototype links → tap actions, primary color and font → theme. Give either file (a .json exported with the Export to Layr Figma plugin; no token needed) or url (needs FIGMA_TOKEN in this MCP server environment). Creates a new project unless into is "active". Afterwards, tidy the result: read layr_get_import_report and layr_lint, then fix with tree ops.',
      inputSchema: {
        file: z.string().optional().describe('Path to a .json exported with the Export to Layr Figma plugin'),
        url: z.string().optional().describe('figma.com/design/<key>/… link; a node-id selects one frame or page. Needs FIGMA_TOKEN.'),
        into: z.enum(['new', 'active']).optional().describe('new project (default) or new pages in the active project'),
        name: z.string().optional().describe('Name for the new project'),
      },
    },
    async ({ file, url, into, name }) =>
      safe(() => {
        if (file) {
          const full = path.resolve(file.replace(/^~(?=\/)/, process.env.HOME ?? '~'))
          const data = JSON.parse(fs.readFileSync(full, 'utf8')) as unknown
          return layrFetch(config, '/api/import/figma', { method: 'POST', body: JSON.stringify({ file: data, into, name }) })
        }
        if (!url) throw new Error('Give file (a plugin export) or url')
        const token = process.env.FIGMA_TOKEN || process.env.FIGMA_ACCESS_TOKEN
        if (!token) {
          throw new Error('FIGMA_TOKEN is not set in the Layr MCP server environment. Export with the Export to Layr Figma plugin and pass file instead.')
        }
        return layrFetch(config, '/api/import/figma', {
          method: 'POST',
          body: JSON.stringify({ url, token, into, name }),
        })
      }),
  )

  server.registerTool(
    'layr_get_import_report',
    {
      description:
        'The latest Figma import report for the active project: screens, theme, stats and notes (inferred layouts, unmatched components, image placeholders, unmapped icons, dropped links), each with screenId/nodeId to fix.',
    },
    async () => safe(() => layrFetch(config, '/api/import/figma/report')),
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
        'Apply scene mutation(s) to the active project. Requires controller when a lease is held. Screen content (preferred, scene v2 layout tree): replaceTree {screenId, root (node with inline children)}, addNode {screenId, parentId, node, index?}, updateNode {screenId, nodeId, props}, moveNode {screenId, nodeId, parentId, index?}, removeNode {screenId, nodeId}. Frames: setOrientation {screenId, orientation}, setDevice {deviceId, screenId?}. Flows: node tap actions via updateNode {action: {type:"navigate", to: screenId, transition?: "push"|"modal"|"sheet"|"dialog"|"fade"|"none"} | {type:"back"} | null} (transition is the intent, played natively per platform in the device preview and share links; leave it unset for the default); journeys via addJourney {journey:{name, steps:[screenIds]}}, updateJourney {journeyId, props}, removeJourney {journeyId}, reorderJourneys {journeyIds} (every id once; the order of the panel and of the canvas \"Arrange by journey\" rows). Screen states (no duplicate screens): setScreenState {screenId, state:{name, description?, nodes:{<nodeId>: props}}}, removeScreenState {screenId, name}. Project components (reusable, with props/variants/slots; see projectComponents + componentsHowTo in the catalog): defineComponent {component:{name, props?, variants?, root}}, updateComponent {name, props} (every instance updates), removeComponent {name, detach?}, detachInstance {screenId, nodeId}; place one with an Instance node {component:"Instance", of, props, variant}. Screens/pages: addScreen, updateScreen, removeScreen, addPage, updatePage, removePage, reorderPages, setActivePage, replaceScene. Legacy absolute elements: addElement, updateElement, removeElement. Canvas shows activePageId only; get_scene returns all pages. The response includes `lint` for the screens touched.',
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
    'layr_list_feedback',
    {
      description: 'Check Layr for open feedback in the latest batch sent from the active project. Set includeUnsent to see all pins. Use layr_get_feedback_crop to view a marked crop.',
      inputSchema: { includeUnsent: z.boolean().optional() },
    },
    async ({ includeUnsent }) => safe(() => layrFetch(config, `/api/v1/feedback${includeUnsent ? '?scope=all' : ''}`)),
  )

  server.registerTool(
    'layr_get_feedback_crop',
    {
      description: 'View the annotated PNG captured when a feedback pin was made.',
      inputSchema: { commentId: z.string() },
    },
    async ({ commentId }) => {
      try {
        const png = await layrFetchBuffer(config, `/api/v1/feedback/${encodeURIComponent(commentId)}/crop.png`)
        return { content: [{ type: 'image' as const, mimeType: 'image/png', data: png.toString('base64') }] }
      } catch (err) {
        return textResult({ error: err instanceof Error ? err.message : String(err) }, true)
      }
    },
  )

  server.registerTool(
    'layr_resolve_comment',
    {
      description: 'Resolve a comment after fixing the issue. Feedback pins require a short reply describing the fix.',
      inputSchema: {
        commentId: z.string(),
        reply: z.string().optional(),
      },
    },
    async ({ commentId, reply }) =>
      safe(() =>
        layrFetch(
          config,
          `/api/v1/comments/${encodeURIComponent(commentId)}/resolve`,
          {
            method: 'POST',
            body: JSON.stringify({ agentId: config.agentId, reply }),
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
