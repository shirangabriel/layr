/**
 * Turn a converted Figma import into Layr pages + screens, either as a fresh
 * scene (new project) or appended to an existing scene (new pages).
 */
import type { TargetPlatform } from '../../projects/types.ts'
import { frameForDevice } from '../../scene/devices.ts'
import { createBlankMultiPlatformScreen, projectScreen, setLayout } from '../../scene/platform-layout.ts'
import { replaceTree } from '../../scene/tree/ops.ts'
import type { MobileScreen, Scene, ScenePage } from '../../scene/types.ts'
import type { FigmaImport } from './convert.ts'

const ORIGIN = 80
const GAP = 80
const ROW_GAP = 160

/** Platforms the import needs, in Layr's preferred order. */
export function platformsOf(result: FigmaImport): TargetPlatform[] {
  const found = new Set(result.pages.flatMap((p) => p.screens.map((s) => s.platform)))
  const order: TargetPlatform[] = ['mobile', 'web', 'desktop']
  const list = order.filter((p) => found.has(p))
  return list.length ? list : ['mobile']
}

function unique(base: string, taken: Set<string>): string {
  let id = base
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`
  taken.add(id)
  return id
}

export interface BuiltImport {
  scene: Scene
  /** Figma screen id → Layr screen id (differs when ids collide with existing screens). */
  renamed: Record<string, string>
  pageIds: string[]
}

/**
 * Add the import to `base` (or an empty scene). Screens on platforms the
 * project doesn't target still get a tree (it renders everywhere) and use the
 * project's default device for those platforms.
 */
export function buildImportScene(
  result: FigmaImport,
  opts: { base?: Scene; platforms: TargetPlatform[]; activePlatform: TargetPlatform; source?: { fileKey: string; importId?: string } },
): BuiltImport {
  const base: Scene = opts.base ?? { version: 1, pages: [], activePageId: '', screens: [] }
  const takenScreens = new Set(base.screens.map((s) => s.id))
  const takenPages = new Set(base.pages.map((p) => p.id))
  const pageNames = new Set(base.pages.map((p) => p.name))

  // Ids first, so prototype links can be re-pointed if a screen id had to change.
  const renamed: Record<string, string> = {}
  for (const p of result.pages) for (const s of p.screens) renamed[s.id] = unique(s.id, takenScreens)

  const pages: ScenePage[] = []
  const screens: MobileScreen[] = []
  for (const p of result.pages) {
    const pageId = unique(`figma-${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'page'}`, takenPages)
    let name = p.name
    for (let i = 2; pageNames.has(name); i++) name = `${p.name} ${i}`
    pageNames.add(name)
    pages.push({ id: pageId, name })

    let x = ORIGIN
    let y = ORIGIN
    let rowHeight = 0
    for (const s of p.screens) {
      const id = renamed[s.id]!
      const blank = createBlankMultiPlatformScreen({ id, name: s.name, x, y, platforms: opts.platforms, orientation: s.orientation, pageId })
      let screen: MobileScreen = blank
      if (opts.platforms.includes(s.platform)) {
        const layout = blank.layouts![s.platform]!
        const frame = frameForDevice(s.deviceId, s.orientation)
        screen = setLayout(blank, s.platform, { ...layout, deviceId: s.deviceId, orientation: s.orientation, width: frame.width, height: frame.height })
      }
      // Re-point links at renamed screens before the tree is stored.
      const root = structuredClone(s.root)
      const fix = (n: typeof root) => {
        if (n.action?.type === 'navigate' && renamed[n.action.to]) n.action = { type: 'navigate', to: renamed[n.action.to]! }
        for (const c of (n.children ?? []) as unknown as (typeof root)[]) fix(c)
      }
      fix(root)
      const prefixed = id === s.id ? root : reprefix(root, s.id, id)
      screen = projectScreen(replaceTree(screen, prefixed), opts.activePlatform)
      if (opts.source) screen.source = { figma: { fileKey: opts.source.fileKey, nodeId: s.figmaId, ...(opts.source.importId ? { importId: opts.source.importId } : {}) } }
      screens.push(screen)
      x += screen.width + GAP
      rowHeight = Math.max(rowHeight, screen.height)
      if (x > 4 * 1600) {
        x = ORIGIN
        y += rowHeight + ROW_GAP
        rowHeight = 0
      }
    }
  }

  const scene: Scene = {
    ...base,
    version: 1,
    pages: [...base.pages, ...pages],
    activePageId: pages[0]?.id ?? base.activePageId,
    screens: [...base.screens, ...screens],
  }
  return { scene, renamed, pageIds: pages.map((p) => p.id) }
}

/** Node ids are prefixed with the screen id; keep that true after a rename. */
function reprefix<T extends { id: string; children?: unknown }>(n: T, from: string, to: string): T {
  const id = n.id.startsWith(`${from}/`) ? `${to}/${n.id.slice(from.length + 1)}` : n.id
  const children = (n.children as T[] | undefined)?.map((c) => reprefix(c, from, to))
  return { ...n, id, ...(children ? { children } : {}) } as T
}
