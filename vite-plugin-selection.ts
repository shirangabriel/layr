import fs from 'node:fs'
import path from 'node:path'
import type { Connect, Plugin, ViteDevServer } from 'vite'
import { createAgentProtocolApi } from './src/agent-protocol/mount.js'
import { handleRenderRoute } from './src/agent-protocol/render.js'
import { handleShareRoute } from './src/agent-protocol/share.js'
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
import { DESIGN_SYSTEMS, DESIGN_SYSTEM_IDS } from './src/design-system/systems.js'
import { GOOGLE_FONTS } from './src/design-system/font-list.js'
import { parseCustomTokens } from './src/design-system/custom-tokens.js'
import { adaptCustomTokens } from './src/design-system/adapters/custom.js'
import { CATALOG, COMPONENTS, CONTAINERS, PROPS, SPACE, STYLE_RADII } from './src/scene/tree/types.js'
import { lintScene, type LintContext } from './src/scene/tree/lint.js'
import { slotsOf } from './src/scene/tree/components.js'
import { COLOR_KEYS } from './src/design-system/custom-tokens.js'
import { resolvePack } from './src/design-system/resolve-pack.js'
import { tokensToCompose, tokensToCss } from './src/design-system/export-tokens.js'
import { handleAssetRoute, listAssets } from './src/agent-protocol/assets.js'
import { createPreviewGuard, handlePreviewLink, loadPreviewToken } from './src/agent-protocol/preview.js'
import { iosBarStyleFor } from './src/preview/status-bar.js'
import { DEVICE_PRESETS, targetPlatformOf } from './src/scene/devices.js'
import { ICON_NAMES } from './src/icons/glyphs.js'
import { MOTION_PLATFORMS, TRANSITIONS, TRANSITION_NOTES } from './src/motion/types.js'
import { MOTION_TOKENS } from './src/motion/tokens.js'
import { LINT_RULES } from './src/scene/tree/lint.js'
import { LAYOUT_GRIDS } from './src/scene/grid.js'
import { FIDELITIES } from './src/projects/types.js'
import { convertFigma, sourceFromFile, sourceFromNodes, type FigmaImport } from './src/import/figma/convert.js'
import { buildImportScene, platformsOf } from './src/import/figma/scene.js'
import { parseFigmaUrl } from './src/import/figma/url.js'
import type { FigmaFile, FigmaNodesResponse } from './src/import/figma/types.js'
import type { Scene, Selection } from './src/scene/types.js'
import { EMPTY_SCENE } from './src/scene/types.js'
import {
  normalizeProjectMeta,
  preferredActivePlatform,
  type ActiveProjectState,
  type ProjectMeta,
  type ProjectTheme,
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

function projectTokensPath(ws: LayrWorkspacePaths, id: string) {
  return path.join(projectDir(ws, id), 'tokens.json')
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
const designSystemIds = () => DESIGN_SYSTEM_IDS

/** Everything an agent needs to build valid screens (`GET /api/v1/catalog`). */
function buildCatalog(scene?: Scene, assets: { name: string; ref: string; type: string }[] = []) {
  return {
    components: COMPONENTS.map((name) => ({
      name,
      group: CATALOG[name].group,
      container: CONTAINERS.has(name),
      props: PROPS[name],
      notes: CATALOG[name].props,
    })),
    propTypes: {
      space: 'spacing token (see spacing)',
      padding: 'spacing token or [vertical, horizontal] tokens',
      icon: 'icon name (see icons)',
      tone: "'default'|'muted'|'primary'|'danger'|'success', or a custom role from tokens.json color.custom (custom design system, e.g. 'paused')",
      icons: 'icon name or list of icon names',
      strings: 'list of strings',
      tabItems: 'list of { icon, label }',
      unit: 'number 0–1',
      percent: 'number 0–100',
      index: '0-based integer',
      aspect: "ratio such as '16:9'",
      scrim: "true (theme scrim token) | 'default' | 'strong' | 'blur' | false | { color?: colour role, opacity?: 0–1, blur?: px 0–64 }. Covers the whole frame, status bar and home indicator included",
      enum: 'an array lists the allowed values',
    },
    nodeKeys: ['id', 'component', 'children', 'layout', 'action', 'overrides', 'hidden', 'slot', 'style'],
    style: {
      notes: 'Limited emphasis on any node, from tokens only (no raw colours). Hi-fi only; wireframes stay neutral. Overridable per layout.',
      background: 'colour role', border: 'colour role (1px)', text: 'colour role (defaults to the background role\'s on- colour)',
      radius: STYLE_RADII, elevation: '0 | 1 | 2 | 3',
      colorRoles: [...COLOR_KEYS, '…custom roles from tokens.json color.custom'],
      example: { style: { background: 'primaryContainer', radius: 'card', elevation: 1 } },
    },
    layout: {
      grow: 'boolean: take the remaining space along the parent Stack',
      align: "'start'|'center'|'end'|'stretch': cross-axis alignment",
      span: 'number: columns spanned inside a Grid',
      maxWidth: 'px: cap width (centered), e.g. 400 for a form column on web',
      position: '{top,right,bottom,left} px: only for children of an Overlay',
    },
    overrideKeys: ['mobile', 'web', 'desktop', 'mobile:portrait', 'mobile:landscape'],
    action: {
      shape: '{ "type": "navigate", "to": "<screenId>", "transition"?: TransitionIntent } | { "type": "back" }',
      notes: 'Any node may carry `action` (set with updateNode, remove with action: null). It is the same on every layout. Navigate links draw as arrows on the canvas. `transition` is the intent; each platform plays its native version in the device preview and share links (Play). Leave it unset for the default: the target\'s open BottomSheet / Dialog opens as a sheet / dialog, otherwise phones push and the web crossfades. A back reverses however its screen arrived.',
    },
    transitions: TRANSITIONS.map((name) => ({ name, notes: TRANSITION_NOTES[name] })),
    motion: {
      notes: 'Motion follows the operating system, not the design system: a screen on an iPhone device moves like iOS, on an Android device like Material, web and desktop like the web. The device preview uses the phone it runs on; the share page lets the viewer switch. Reduced Motion turns every transition into a short crossfade.',
      platforms: MOTION_PLATFORMS,
      tokens: Object.fromEntries(
        MOTION_PLATFORMS.map((p) => [p, Object.fromEntries(Object.entries(MOTION_TOKENS[p]).map(([use, spec]) => [use, spec.native]))]),
      ),
    },
    journeys: {
      shape: '{ id, name, description?, steps: screenId[] }',
      ops: 'addJourney { journey: { name, steps?, description?, id? } }, updateJourney { journeyId, props }, removeJourney { journeyId }, reorderJourneys { journeyIds } (every id once)',
      notes: 'Steps are in order and may cross pages. scene.journeys order is the order in the Journeys panel and the rows of the canvas "Arrange by journey" view. Lint reports a journey-gap when step i has no action navigating to step i+1.',
    },
    spacing: SPACE,
    grids: LAYOUT_GRIDS,
    icons: ICON_NAMES,
    fidelities: FIDELITIES,
    designSystems: DESIGN_SYSTEMS,
    customTokens: {
      notes: "Design system \"custom\" reads the project's tokens.json (layr_get_tokens / layr_set_tokens, GET/POST /api/projects/tokens). Every key is optional and deep-merges onto the base pack; colours are #RRGGBB; a fill without its on- pair gets a contrast-derived one. Unknown keys are rejected with their path.",
      shape: {
        extends: "'material' | 'apple' (default material)",
        name: 'display name in the design-system picker',
        font: 'Google font id (see fonts)',
        color: 'primary, secondary, tertiary, primaryContainer, secondaryContainer, surface, surfaceContainerLow/surfaceContainer/surfaceContainerHigh, error, errorContainer, success, warning (each with its on- pair), onSurface, onSurfaceVariant, outline, outlineVariant, fieldBackground, placeholder, plus custom: { <role>: { color, on? } }',
        type: '{ display|title|headline|body|label|caption: { size?, weight?, lineHeight?, letterSpacing? } } in px',
        radius: '{ button, field, image, card, chip, sheet } in px',
        elevation: '{ "1"|"2"|"3": CSS box-shadow }',
        scrim: '{ color?: #RRGGBB, opacity?: 0–1, blur?: px 0–64 } behind BottomSheet / Dialog (Material default black 32%, Apple 40%, no blur). Blur is Android 12+ and often off, so the colour must work alone',
        components: "{ buttonHeight?, fieldHeight?, field?: 'filled'|'outlined', card?: 'elevated'|'filled'|'outlined' }",
      },
      example: { extends: 'material', name: 'Field Ops', color: { primary: '#0B6E4F', custom: { paused: { color: '#B54708', on: '#FFFFFF' } } }, radius: { card: 16 } },
    },
    fonts: GOOGLE_FONTS.map((f) => ({ id: f.id, family: f.family })),
    devices: DEVICE_PRESETS.map((d) => ({
      id: d.id,
      name: d.name,
      platform: targetPlatformOf(d),
      width: d.width,
      height: d.height,
    })),
    assets: {
      notes: 'Project files referenced as "asset:<name>": Image.src / Avatar.src / PhotoTile.src for photos and illustrations, and any icon prop (Icon.name, Button.icon, ListItem.leading…) for a monochrome SVG glyph (tinted like built-in icons). Upload with layr_upload_asset or POST /api/v1/assets?name=<file> (raw bytes; svg, png, jpg, webp, gif; 10 MB).',
      list: assets.map((a) => ({ ref: a.ref, type: a.type })),
    },
    projectComponents: (scene?.components ?? []).map((c) => ({
      name: c.name,
      description: c.description,
      props: c.props ?? {},
      variants: Object.fromEntries(Object.entries(c.variants ?? {}).map(([axis, v]) => [axis, { options: v.options, default: v.default ?? v.options[0] }])),
      slots: slotsOf(c),
    })),
    componentsHowTo: {
      define: 'defineComponent { component: { name: "JobCard", description?, props?: { title: { type: "string", default: "Job" } }, variants?: { status: { options: ["accepted","paused"], default?, patches?: { paused: { "<nodeId>": { tone: "paused" } } } } }, root: <node with inline children> } }',
      bind: 'A node in the component reads a prop with { "$prop": "title" } as a prop value (e.g. "text": { "$prop": "title" }).',
      slots: "Put a Slot node (name, default 'content') where an instance's children go; children pick a slot with `slot`.",
      place: '{ "id": "home/job1", "component": "Instance", "of": "JobCard", "props": { "title": "Fix boiler" }, "variant": { "status": "paused" } }',
      ops: 'updateComponent { name, props: { description?, props?, variants?, root?, name? } } (instances update everywhere), removeComponent { name, detach? }, detachInstance { screenId, nodeId }',
      hidden: 'Any node may set hidden: true (in a variant patch, an override, or a screen state) to drop it.',
    },
    lintRules: LINT_RULES,
  }
}

/** Apply a partial theme update; `null` clears a field back to the system default. */
function mergeTheme(prev: ProjectTheme | undefined, patch: Record<string, unknown>): ProjectTheme {
  const next: ProjectTheme = { ...prev }
  if ('designSystem' in patch) {
    const v = patch.designSystem
    if (v === null) delete next.designSystem
    else if (typeof v === 'string' && designSystemIds().includes(v)) next.designSystem = v
    else throw new Error(`designSystem must be one of: ${designSystemIds().join(', ')}`)
  }
  if ('primaryColor' in patch) {
    const v = patch.primaryColor
    if (v === null) delete next.primaryColor
    else if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) next.primaryColor = v.toUpperCase()
    else throw new Error('primaryColor must be "#RRGGBB" or null')
  }
  if ('font' in patch) {
    const v = patch.font
    if (v === null || v === 'pack') delete next.font
    else if (typeof v === 'string' && GOOGLE_FONTS.some((f) => f.id === v)) next.font = v
    else throw new Error(`font must be null or one of: ${GOOGLE_FONTS.map((f) => f.id).join(', ')}`)
  }
  return next
}

/** Fetch a Figma file (or one node of it) with the user's personal access token. */
async function fetchFigma(url: string, token: string): Promise<{ result: FigmaImport; fileKey: string }> {
  const ref = parseFigmaUrl(url)
  const api = ref.nodeId
    ? `https://api.figma.com/v1/files/${ref.fileKey}/nodes?ids=${encodeURIComponent(ref.nodeId)}`
    : `https://api.figma.com/v1/files/${ref.fileKey}`
  const res = await fetch(api, { headers: { 'X-Figma-Token': token } })
  if (res.status === 403) throw new Error('Figma refused the token (403). Check FIGMA_TOKEN and that it can read this file.')
  if (res.status === 404) throw new Error('Figma file not found (404). Check the link.')
  if (!res.ok) throw new Error(`Figma API ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const body = (await res.json()) as FigmaFile | FigmaNodesResponse
  const source = 'nodes' in body ? sourceFromNodes(body) : sourceFromFile(body)
  return { result: convertFigma(source), fileKey: ref.fileKey }
}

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

  /** Old workspace-wide `.layr/state/design-system.json` → each project's theme. */
  const migrateWorkspaceDesignSystem = () => {
    const legacy = path.join(ws.stateDir, 'design-system.json')
    if (!fs.existsSync(legacy)) return
    const id = readJson<{ id?: string }>(legacy, {}).id
    if (id && designSystemIds().includes(id)) {
      for (const pid of listProjectIds(ws)) {
        const meta = readProjectMeta(ws, pid)
        if (meta && !meta.theme?.designSystem) {
          writeJson(projectMetaPath(ws, pid), { ...meta, theme: { ...meta.theme, designSystem: id } })
        }
      }
    }
    fs.unlinkSync(legacy)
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

  /** What lint needs from the active project besides the scene (custom tones: tokens.json color.custom when the theme is custom). */
  /** The active project's assets folder (`asset:<name>` refs). */
  const activeAssetsDir = (): string | null => {
    const { activeId } = readActive()
    return activeId ? path.join(projectDir(ws, activeId), 'assets') : null
  }

  const lintContextForActive = (): LintContext => {
    const { activeId } = readActive()
    const meta = activeId ? readProjectMeta(ws, activeId) : null
    if (!activeId) return {}
    const custom = meta?.theme?.designSystem === 'custom'
    const file = custom ? readJson<{ color?: { custom?: Record<string, unknown> } } | null>(projectTokensPath(ws, activeId), null) : null
    // The tokens the canvas renders with, so contrast and touch targets are checked against the real look.
    const pack = resolvePack(meta?.theme, file)
    return {
      customTones: custom ? Object.keys(file?.color?.custom ?? {}) : [],
      tokens: pack.tokens,
      assets: listAssets(activeAssetsDir()).map((a) => a.name),
    }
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
    // Device preview: the tags a phone reads before any script runs. iOS takes the status bar
    // style when a Home Screen web app is added and launched (src/preview/status-bar.ts).
    transformIndexHtml(html, ctx) {
      const url = ctx.originalUrl ?? ctx.path
      if (!url.startsWith('/preview')) return html
      let style = 'default'
      try {
        style = iosBarStyleFor(readScene(), new URLSearchParams(url.split('?')[1] ?? '').get('screen'))
      } catch {
        // no active project: the page says so
      }
      return html.replace(
        /<meta name="viewport"[^>]*>/,
        '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover" />\n' +
          '    <meta name="apple-mobile-web-app-capable" content="yes" />\n' +
          '    <meta name="mobile-web-app-capable" content="yes" />\n' +
          `    <meta name="apple-mobile-web-app-status-bar-style" content="${style}" />`,
      )
    },
    configureServer(server) {
      serverRef = server
      console.info(
        `[layr] workspace=${ws.workspaceRoot}  data=${ws.layrDir}`,
      )
      ensureBootstrap()
      migrateWorkspaceDesignSystem()

      protocolApi = createAgentProtocolApi({ workspacePaths: ws, getActiveProjectId: () => readActive().activeId })
      // Device preview: other machines need the token and only read (src/agent-protocol/preview.ts).
      const previewToken = loadPreviewToken(ws.stateDir)
      server.middlewares.use(createPreviewGuard(previewToken))
      server.middlewares.use((req, res, next) => {
        const [pathOnly, query = ''] = (req.url ?? '').split('?')
        if (
          handlePreviewLink(req, res, pathOnly, query, {
            token: previewToken,
            port: () => {
              const a = server.httpServer?.address()
              return a && typeof a === 'object' ? a.port : server.config.server.port
            },
            host: () => server.config.server.host,
          })
        )
          return
        if (pathOnly === '/api/v1/catalog' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          let scene: Scene | undefined
          try {
            scene = readScene()
          } catch {
            // no active project: static catalog only
          }
          res.end(JSON.stringify(buildCatalog(scene, listAssets(activeAssetsDir()))))
          return
        }
        if (
          handleRenderRoute(req, res, pathOnly, query, readScene, () => mutationContextForActive().platforms, () => {
            const { activeId } = readActive()
            return (activeId && readProjectMeta(ws, activeId)?.name) || 'Layr'
          })
        )
          return
        if (
          handleShareRoute(req, res, pathOnly, {
            stateDir: ws.stateDir,
            activeProject: () => {
              const { activeId } = readActive()
              const meta = activeId ? readProjectMeta(ws, activeId) : null
              return activeId ? { id: activeId, name: meta?.name || activeId, dir: projectDir(ws, activeId) } : null
            },
            selfUrl: () => {
              const a = server.httpServer?.address()
              const port = a && typeof a === 'object' ? a.port : server.config.server.port
              return `http://127.0.0.1:${port}`
            },
          })
        )
          return
        if (handleAssetRoute(req, res, pathOnly, query, activeAssetsDir, () => { bump(); bumpProjects() })) return
        if (pathOnly === '/api/v1/export/tokens' && req.method === 'GET') {
          try {
            const params = new URLSearchParams(query)
            const format = params.get('format') ?? 'css'
            const { activeId } = readActive()
            if (!activeId) throw new Error('No active project')
            const meta = readProjectMeta(ws, activeId)
            const file = meta?.theme?.designSystem === 'custom' ? readJson<unknown>(projectTokensPath(ws, activeId), null) : null
            const pack = resolvePack(meta?.theme, file)
            // The project's font choice wins over the design system's, as on the canvas.
            const font = meta?.theme?.font ? GOOGLE_FONTS.find((f) => f.id === meta.theme!.font) : undefined
            if (font) pack.tokens = { ...pack.tokens, fontFamily: `'${font.family}', system-ui, sans-serif` }
            let files: Record<string, string>
            if (format === 'css') files = { 'tokens.css': tokensToCss(pack, { prefix: params.get('prefix') ?? undefined }) }
            else if (format === 'compose') {
              const pkg = params.get('package') ?? undefined
              if (pkg && !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/.test(pkg)) throw new Error('package must be a Kotlin package name, e.g. com.example.ui.theme')
              files = tokensToCompose(pack, { packageName: pkg, themeName: params.get('theme') ?? meta?.name })
            } else throw new Error('format must be "css" or "compose"')
            if (params.get('raw') === '1' && format === 'css') {
              res.setHeader('Content-Type', 'text/css; charset=utf-8')
              res.end(files['tokens.css'])
              return
            }
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ format, designSystem: pack.id, files }))
          } catch (err) {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }))
          }
          return
        }
        if (pathOnly === '/api/v1/lint' && req.method === 'GET') {
          try {
            const params = new URLSearchParams(query)
            const ids = params.getAll('screenId').flatMap((v) => v.split(',')).filter(Boolean)
            const scene = readScene()
            const unknown = ids.filter((id) => !scene.screens.some((s) => s.id === id))
            if (unknown.length) throw new Error(`Screen not found: ${unknown.join(', ')}`)
            const pageId = params.get('pageId')
            const scoped = pageId ? scene.screens.filter((s) => s.pageId === pageId).map((s) => s.id) : undefined
            const report = lintScene(scene, mutationContextForActive().platforms, ids.length ? ids : scoped, lintContextForActive())
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(report))
          } catch (err) {
            res.statusCode = 400
            res.end(err instanceof Error ? err.message : 'Lint failed')
          }
          return
        }
        next()
      })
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

        if (pathOnly === '/api/projects/review' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as { projectId?: string; showStates?: unknown; fullLength?: unknown }
              const projectId = body.projectId || readActive().activeId
              if (!projectId || !isSafeProjectId(projectId)) throw new Error('projectId required')
              const meta = readProjectMeta(ws, projectId)
              if (!meta) throw new Error(`Project not found: ${projectId}`)
              const review = { ...(meta.review ?? {}) }
              for (const key of ['showStates', 'fullLength'] as const) {
                const v = body[key]
                if (v === undefined) continue
                if (v !== null && typeof v !== 'boolean') throw new Error(`${key} must be true, false or null`)
                if (v === null) delete review[key]
                else review[key] = v
              }
              writeJson(projectMetaPath(ws, projectId), {
                ...meta,
                review,
                updatedAt: new Date().toISOString(),
              })
              bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true, project: readProjectMeta(ws, projectId) }))
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to set review view')
            })
          return
        }

        if (pathOnly === '/api/projects/theme' && req.method === 'POST') {
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as Record<string, unknown> & { projectId?: string }
              const projectId = body.projectId || readActive().activeId
              if (!projectId || !isSafeProjectId(projectId)) throw new Error('projectId required')
              const meta = readProjectMeta(ws, projectId)
              if (!meta) throw new Error(`Project not found: ${projectId}`)
              const { projectId: _ignored, ...patch } = body
              const theme = mergeTheme(meta.theme, patch)
              writeJson(projectMetaPath(ws, projectId), {
                ...meta,
                theme,
                updatedAt: new Date().toISOString(),
              })
              bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true, project: readProjectMeta(ws, projectId) }))
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Failed to set theme')
            })
          return
        }

        // Custom design-system tokens (`tokens.json` next to the project's scene).
        if (pathOnly === '/api/projects/tokens' && (req.method === 'GET' || req.method === 'POST')) {
          const send = (code: number, body: unknown) => {
            res.statusCode = code
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(body))
          }
          const run = (projectId: string | undefined, tokens?: unknown, write = false) => {
            const id = projectId || readActive().activeId
            if (!id || !isSafeProjectId(id)) throw new Error('projectId required')
            if (!readProjectMeta(ws, id)) throw new Error(`Project not found: ${id}`)
            const file = projectTokensPath(ws, id)
            if (write) {
              if (tokens === null) fs.rmSync(file, { force: true })
              else writeJson(file, parseCustomTokens(tokens))
              touchProject(ws, id)
              bumpProjects()
            }
            const stored = readJson<unknown>(file, null)
            return { ok: true, projectId: id, tokens: stored, resolved: adaptCustomTokens(stored).tokens }
          }
          if (req.method === 'GET') {
            try {
              const q = new URL(req.url ?? '', 'http://x').searchParams.get('projectId')
              send(200, run(q || undefined))
            } catch (err) {
              send(400, { error: (err as Error).message })
            }
            return
          }
          void readBody(req)
            .then((data) => {
              const body = JSON.parse(data || '{}') as { projectId?: string; tokens?: unknown }
              if (!('tokens' in body)) throw new Error('tokens required (an object, or null to remove the file)')
              send(200, run(body.projectId, body.tokens, true))
            })
            .catch((err: Error) => send(400, { error: err.message || 'Failed to set tokens' }))
          return
        }

        // Figma import: new project (default) or new pages in the active project.
        if (pathOnly === '/api/import/figma' && req.method === 'POST') {
          void readBody(req)
            .then(async (data) => {
              const body = JSON.parse(data || '{}') as {
                url?: string
                token?: string
                file?: FigmaFile | FigmaNodesResponse
                into?: 'new' | 'active'
                name?: string
              }
              let result: FigmaImport
              let fileKey = 'local'
              if (body.file) {
                const file = body.file as Partial<FigmaFile & FigmaNodesResponse> & { layr?: { fileKey?: string } }
                if (!file || typeof file !== 'object' || (!file.document && !file.nodes)) {
                  throw new Error("That file isn't a Figma export. Export it with the Export to Layr Figma plugin (figma-plugin/ in the Layr repo).")
                }
                result = convertFigma(file.nodes ? sourceFromNodes(file as FigmaNodesResponse) : sourceFromFile(file as FigmaFile))
                if (typeof file.layr?.fileKey === 'string') fileKey = file.layr.fileKey
              } else if (body.url) {
                const token = body.token || process.env.FIGMA_TOKEN || process.env.FIGMA_ACCESS_TOKEN
                if (!token) {
                  throw new Error('Set FIGMA_TOKEN to a Figma personal access token (Figma → Settings → Security → Personal access tokens, scope: file content read).')
                }
                ;({ result, fileKey } = await fetchFigma(body.url, token))
              } else {
                throw new Error('Provide a Figma "url" (or an exported "file")')
              }
              if (!result.stats.screens) throw new Error('No frames found to import (screens are top-level frames at least 240×240).')

              let projectId: string
              let built: ReturnType<typeof buildImportScene>
              const importId = `figma-${Date.now().toString(36)}`
              const now = new Date().toISOString()
              if (body.into === 'active') {
                const ctx = mutationContextForActive()
                built = buildImportScene(result, { base: readScene(), platforms: ctx.platforms, activePlatform: ctx.platform, source: { fileKey, importId } })
                writeScene(built.scene)
                projectId = readActive().activeId
              } else {
                const platforms = platformsOf(result)
                const activePlatform = preferredActivePlatform(platforms)
                const name = (body.name || result.name || 'Figma import').trim()
                projectId = uniqueProjectId(name)
                built = buildImportScene(result, { platforms, activePlatform, source: { fileKey, importId } })
                const theme = mergeTheme(undefined, {
                  ...(result.theme.designSystem ? { designSystem: result.theme.designSystem } : {}),
                  ...(result.theme.primaryColor ? { primaryColor: result.theme.primaryColor } : {}),
                  ...(result.theme.font ? { font: result.theme.font } : {}),
                })
                writeJson(projectMetaPath(ws, projectId), {
                  id: projectId,
                  name,
                  createdAt: now,
                  updatedAt: now,
                  platforms,
                  activePlatform,
                  fidelity: result.fidelity,
                  theme,
                } satisfies ProjectMeta)
                writeJson(projectScenePath(ws, projectId), normalizeScene(built.scene, platforms))
                setActiveProject(projectId)
              }
              // The report is what an agent works through to tidy the import.
              const rename = (id?: string) => (id ? (built.renamed[id] ?? id) : id)
              const report = {
                source: body.url ? { url: body.url.replace(/[?#].*$/, ''), fileKey } : { file: true, ...(fileKey !== 'local' ? { fileKey } : {}) },
                importedAt: now,
                importId,
                into: body.into === 'active' ? 'active' : 'new',
                projectId,
                pages: built.pageIds,
                screens: result.pages.flatMap((p) => p.screens.map((s) => ({ id: rename(s.id), name: s.name, figmaId: s.figmaId, platform: s.platform, deviceId: s.deviceId }))),
                theme: result.theme,
                fidelity: result.fidelity,
                stats: result.stats,
                issues: result.issues.map((i) => ({ ...i, screenId: rename(i.screenId) })),
              }
              writeJson(path.join(projectDir(ws, projectId), 'figma-import.json'), report)
              bumpProjects()
              const lint = lintScene(readScene(), mutationContextForActive().platforms, report.screens.map((s) => s.id!), lintContextForActive())
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true, ...report, issues: report.issues.slice(0, 200), lint: lint.summary }))
            })
            .catch((err: Error) => {
              res.statusCode = 400
              res.end(err.message || 'Figma import failed')
            })
          return
        }

        // Where the Export to Layr Figma plugin lives, for the import dialog's setup hint.
        if (pathOnly === '/api/import/figma/plugin' && req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ manifest: path.join(pkgRoot, 'figma-plugin', 'manifest.json') }))
          return
        }

        if (pathOnly === '/api/import/figma/report' && req.method === 'GET') {
          const file = path.join(projectDir(ws, readActive().activeId), 'figma-import.json')
          res.setHeader('Content-Type', 'application/json')
          res.end(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : JSON.stringify(null))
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
                fidelity: srcMeta.fidelity,
                ...(meta.theme ? { theme: meta.theme } : {}),
                ...(srcMeta.review ? { review: srcMeta.review } : {}),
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
              // Lint the screens this call touched so agents see problems right away.
              const list = Array.isArray(mutations) ? mutations : [mutations]
              const touched = [
                ...new Set(
                  list.flatMap((m) =>
                    'screenId' in m && typeof m.screenId === 'string'
                      ? [m.screenId]
                      : m.op === 'addScreen'
                        ? [m.screen.id]
                        : m.op === 'addJourney' || m.op === 'updateJourney'
                          ? (nextScene.journeys?.find((j) =>
                              m.op === 'addJourney' ? j.name === m.journey.name.trim() : j.id === m.journeyId,
                            )?.steps ?? [])
                          : m.op === 'defineComponent' || m.op === 'updateComponent'
                            ? // Screens with instances of the component (they changed too).
                              nextScene.screens
                                .filter((s) => Object.values(s.nodes ?? {}).some((n) => n.component === 'Instance' && (n.of === (m.op === 'defineComponent' ? m.component.name : (m.props.name ?? m.name)))))
                                .map((s) => s.id)
                            : [],
                  ),
                ),
              ].filter((id) => nextScene.screens.some((s) => s.id === id))
              const lint = touched.length
                ? lintScene(nextScene, mutationContextForActive().platforms, touched, lintContextForActive())
                : undefined
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  revision,
                  scene: nextScene,
                  activeId: readActive().activeId,
                  ...(lint ? { lint } : {}),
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

        // Legacy: design system now lives in the active project's theme.
        if (pathOnly === '/api/design-system' && req.method === 'GET') {
          const meta = readProjectMeta(ws, readActive().activeId)
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ id: meta?.theme?.designSystem ?? null }))
          return
        }
        if (pathOnly === '/api/design-system' && req.method === 'PUT') {
          void readBody(req)
            .then((data) => {
              const parsed = JSON.parse(data) as { id?: string | null }
              const projectId = readActive().activeId
              const meta = readProjectMeta(ws, projectId)
              if (!meta) throw new Error('No active project')
              const theme = mergeTheme(meta.theme, { designSystem: parsed.id ?? null })
              writeJson(projectMetaPath(ws, projectId), { ...meta, theme, updatedAt: new Date().toISOString() })
              bumpProjects()
              res.setHeader('Content-Type', 'application/json')
              res.end(JSON.stringify({ ok: true, id: theme.designSystem ?? null }))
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
