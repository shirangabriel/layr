import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Layr package root (this repo / installed package) — canvas source, Vite config.
 * Distinct from the consumer workspace, which holds design data under `.layr/`.
 */
export function packageRoot(): string {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
}

/**
 * Consumer workspace: product repo (or Layr itself in local dev).
 * Override with LAYR_WORKSPACE or --workspace.
 */
export function resolveWorkspaceRoot(
  explicit?: string | null,
): string {
  const fromEnv = explicit?.trim() || process.env.LAYR_WORKSPACE?.trim()
  if (fromEnv) return path.resolve(fromEnv)
  return path.resolve(process.cwd())
}

export interface LayrWorkspacePaths {
  /** Consumer project root */
  workspaceRoot: string
  /** `.layr` under the workspace */
  layrDir: string
  /** Design projects live here */
  projectsDir: string
  activePath: string
  /** Written by `layr start` so MCP can find this instance */
  runtimePath: string
  /** Ephemeral agent protocol + selection mirrors */
  stateDir: string
  selectionPath: string
  legacyCommandPath: string
  commandsPath: string
  controllerPath: string
  commentsPath: string
}

/** Live instance pointer for agents / MCP in this workspace. */
export interface LayrRuntime {
  version: 1
  url: string
  port: number
  host: string
  pid: number
  workspace: string
  startedAt: string
}

export function workspacePaths(workspaceRoot: string): LayrWorkspacePaths {
  const root = path.resolve(workspaceRoot)
  const layrDir = path.join(root, '.layr')
  const projectsDir = path.join(layrDir, 'projects')
  const stateDir = path.join(layrDir, 'state')
  return {
    workspaceRoot: root,
    layrDir,
    projectsDir,
    activePath: path.join(layrDir, 'active.json'),
    runtimePath: path.join(layrDir, 'runtime.json'),
    stateDir,
    selectionPath: path.join(stateDir, 'selection.json'),
    legacyCommandPath: path.join(stateDir, 'pending-command.json'),
    commandsPath: path.join(stateDir, 'commands.json'),
    controllerPath: path.join(stateDir, 'controller.json'),
    commentsPath: path.join(stateDir, 'comments.json'),
  }
}

export function writeRuntime(
  paths: LayrWorkspacePaths,
  runtime: LayrRuntime,
): void {
  fs.mkdirSync(paths.layrDir, { recursive: true })
  fs.writeFileSync(
    paths.runtimePath,
    `${JSON.stringify(runtime, null, 2)}\n`,
    'utf8',
  )
}

export function readRuntime(
  paths: LayrWorkspacePaths,
): LayrRuntime | null {
  if (!fs.existsSync(paths.runtimePath)) return null
  try {
    return JSON.parse(fs.readFileSync(paths.runtimePath, 'utf8')) as LayrRuntime
  } catch {
    return null
  }
}

export function clearRuntime(paths: LayrWorkspacePaths): void {
  try {
    if (fs.existsSync(paths.runtimePath)) fs.unlinkSync(paths.runtimePath)
  } catch {
    // ignore
  }
}

/**
 * Resolve the canvas URL for MCP: explicit env → workspace runtime file → default.
 */
export function resolveLayrUrl(explicit?: string | null): string {
  const fromEnv = explicit?.trim() || process.env.LAYR_URL?.trim()
  if (fromEnv) return fromEnv.replace(/\/$/, '')

  const ws = workspacePaths(resolveWorkspaceRoot())
  const runtime = readRuntime(ws)
  if (runtime?.url) return runtime.url.replace(/\/$/, '')

  return 'http://localhost:5173'
}

/**
 * One-time copy from legacy in-repo paths (src/projects, src/scene/*.json,
 * src/agent-protocol/state) into `.layr/` when the workspace has no projects yet.
 */
export function migrateLegacyLayoutIfNeeded(
  paths: LayrWorkspacePaths,
  pkgRoot: string,
): void {
  const hasNewProjects =
    fs.existsSync(paths.projectsDir) &&
    fs.readdirSync(paths.projectsDir, { withFileTypes: true }).some((d) =>
      d.isDirectory(),
    )
  if (hasNewProjects) return

  const legacyProjects = path.join(pkgRoot, 'src/projects')
  if (!fs.existsSync(legacyProjects)) return

  const entries = fs.readdirSync(legacyProjects, { withFileTypes: true })
  const dirs = entries.filter((d) => d.isDirectory())
  if (dirs.length === 0) return

  fs.mkdirSync(paths.projectsDir, { recursive: true })
  for (const d of dirs) {
    copyDirRecursive(
      path.join(legacyProjects, d.name),
      path.join(paths.projectsDir, d.name),
    )
  }

  const legacyActive = path.join(legacyProjects, 'active.json')
  if (fs.existsSync(legacyActive) && !fs.existsSync(paths.activePath)) {
    fs.mkdirSync(paths.layrDir, { recursive: true })
    fs.copyFileSync(legacyActive, paths.activePath)
  }

  // Prefer copying protocol state if present (optional).
  copyIfExists(
    path.join(pkgRoot, 'src/scene/selection.json'),
    paths.selectionPath,
  )
  copyIfExists(
    path.join(pkgRoot, 'src/scene/pending-command.json'),
    paths.legacyCommandPath,
  )
  const legacyState = path.join(pkgRoot, 'src/agent-protocol/state')
  for (const name of ['commands.json', 'controller.json', 'comments.json']) {
    copyIfExists(path.join(legacyState, name), path.join(paths.stateDir, name))
  }
}

function copyIfExists(from: string, to: string) {
  if (!fs.existsSync(from) || fs.existsSync(to)) return
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
}

function copyDirRecursive(from: string, to: string) {
  if (fs.existsSync(to)) return
  fs.mkdirSync(to, { recursive: true })
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name)
    const dest = path.join(to, entry.name)
    if (entry.isDirectory()) copyDirRecursive(src, dest)
    else fs.copyFileSync(src, dest)
  }
}
