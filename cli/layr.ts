#!/usr/bin/env node
/**
 * Layr CLI — design software for any product repo.
 *
 *   cd ProjectA && layr init      # connect agents, then start the canvas
 *   cd ProjectA && layr start     # browser + server bound to this project
 *   layr mcp                      # agent bridge → ProjectA/.layr/runtime.json
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  clearRuntime,
  packageRoot,
  resolveLayrUrl,
  resolveWorkspaceRoot,
  workspacePaths,
  writeRuntime,
  type LayrRuntime,
} from '../src/workspace.ts'
import { AGENTS, parseAgents, runInit } from './init.ts'
import { loadShareConfig, saveShareConfig } from '../src/agent-protocol/share.ts'

const pkgRoot = packageRoot()
const args = process.argv.slice(2)
const cmd = args[0] ?? 'help'

function printHelp() {
  console.log(`Layr — UI/UX design tool for agents

Typical flow:

  cd ProjectA
  layr init               # connect your agents + open the canvas (first time)
  layr start              # later: open the canvas
  # Your agent in ProjectA attaches via MCP "layr mcp"

  cd ../ProjectB
  layr start --port 5180  # separate instance for ProjectB

Commands:
  layr init [--agent <${AGENTS.join('|')}|all>[,...]] [--force] [--no-start] [start flags]
  layr start [--port <n>] [--host <host>] [--lan] [--workspace <path>] [--no-open]
                        --lan: also listen on the local network, to preview screens on a phone
  layr import figma <export.json | url> [--into active] [--name <project name>]
  layr share [--journey <id> | --page <id>] [--no-full-length]
                        publish the active project's screens to a link (same link each time)
  layr share status | stop | setup --url <share service> --token <token>
  layr publish          push the latest changes to the project's link (same scope as last time)
  layr mcp
  layr help

Environment:
  LAYR_WORKSPACE   Project root (default: current directory)
  LAYR_URL         Override canvas URL for MCP (else .layr/runtime.json)
  FIGMA_TOKEN      Figma personal access token, only for importing by link (file content: read)
  LAYR_SHARE_URL   Share service (else ~/.layr/share.json from \`layr share setup\`)
  LAYR_SHARE_TOKEN Share service token
`)
}

/** `layr import figma <url>`: the running canvas does the work (so it updates live). */
async function runImport(argv: string[]) {
  const [kind, url] = argv
  if (kind !== 'figma' || (!url && !parseFlag(argv, '--file'))) {
    throw new Error('usage: layr import figma <export.json | figma link> [--into active] [--name <project name>]')
  }
  // A plugin export can be passed directly: `layr import figma design.figma.json`
  const file = parseFlag(argv, '--file') ?? (url && /\.json$/i.test(url) && fs.existsSync(url) ? url : undefined)
  const body: Record<string, unknown> = {
    into: parseFlag(argv, '--into') === 'active' ? 'active' : 'new',
    ...(parseFlag(argv, '--name') ? { name: parseFlag(argv, '--name') } : {}),
  }
  if (file) body.file = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'))
  else {
    body.url = url
    const token = process.env.FIGMA_TOKEN || process.env.FIGMA_ACCESS_TOKEN
    if (!token) {
      throw new Error('Set FIGMA_TOKEN to a Figma personal access token (Figma → Settings → Security → Personal access tokens, scope: file content read).')
    }
    body.token = token
  }
  const base = resolveLayrUrl()
  let res: Response
  try {
    res = await fetch(`${base}/api/import/figma`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new Error(`Layr isn't running at ${base}. Start it with \`layr start\` first.`)
  }
  const text = await res.text()
  if (!res.ok) throw new Error(text)
  const r = JSON.parse(text) as {
    projectId: string
    screens: { id: string; name: string; deviceId: string }[]
    stats: { screens: number; components: number; links: number; inferredLayouts: number; imagePlaceholders: number }
    theme: Record<string, string>
    fidelity: string
    issues: { kind: string; screenId?: string; message: string }[]
    lint: { errors: number; warnings: number }
  }
  console.info(`Imported ${r.stats.screens} screens into "${r.projectId}" (${r.fidelity})`)
  for (const s of r.screens) console.info(`  ${s.id.padEnd(28)} ${s.deviceId}`)
  console.info(`  ${r.stats.components} components matched · ${r.stats.links} prototype links · ${r.stats.inferredLayouts} layouts inferred · ${r.stats.imagePlaceholders} image placeholders`)
  if (Object.keys(r.theme).length) console.info(`  theme: ${Object.entries(r.theme).map(([k, v]) => `${k} ${v}`).join(', ')}`)
  console.info(`  lint: ${r.lint.errors} errors, ${r.lint.warnings} warnings`)
  if (r.issues.length) {
    console.info(`\n${r.issues.length} notes (full report: .layr/projects/${r.projectId}/figma-import.json):`)
    for (const i of r.issues.slice(0, 15)) console.info(`  [${i.kind}] ${i.screenId ? `${i.screenId}: ` : ''}${i.message}`)
    if (r.issues.length > 15) console.info(`  …and ${r.issues.length - 15} more`)
  }
  console.info('\nNext: ask your agent to "tidy the Figma import" (it reads the report and lint).')
}

/** `layr share`: the running canvas renders the screens and publishes them to the share service. */
async function runShare(argv: string[]) {
  const sub = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'publish'
  if (sub === 'setup') {
    const url = parseFlag(argv, '--url') ?? process.env.LAYR_SHARE_URL
    const token = parseFlag(argv, '--token') ?? process.env.LAYR_SHARE_TOKEN
    if (!url || !token) throw new Error('usage: layr share setup --url <share service, e.g. https://layr.example.com> --token <token>')
    saveShareConfig({ url, token })
    console.info(`Sharing set up: links will be on ${new URL(url).origin}/s/…  (saved in ~/.layr/share.json)`)
    return
  }
  const base = resolveLayrUrl()
  const call = async (method: string, body?: unknown) => {
    let res: Response
    try {
      res = await fetch(`${base}/api/v1/share`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch {
      throw new Error(`Layr isn't running at ${base}. Start it with \`layr start\` first.`)
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok) throw new Error(String(data.error ?? res.statusText))
    return data
  }
  if (sub === 'status') {
    const r = await call('GET')
    const share = r.share as { url: string; sharedAt: string; screens: number; changed: boolean } | null
    console.info(r.configured ? `Share service  ${r.service}` : 'Sharing is not set up (layr share setup --url … --token …)')
    console.info(share ? `Shared         ${share.url}  (${share.screens} screens, ${share.sharedAt})` : 'This project is not shared')
    if (share) console.info(share.changed ? 'Changes        not published yet (layr publish)' : 'Changes        all published')
    return
  }
  if (sub === 'stop') {
    const r = await call('DELETE')
    console.info(`Stopped sharing. ${r.url} now shows "not found".`)
    return
  }
  if (sub !== 'publish') throw new Error(`Unknown: layr share ${sub}`)
  if (!loadShareConfig()) throw new Error('Sharing is not set up. Run: layr share setup --url <share service> --token <token>')
  console.info('Rendering screens on the canvas and uploading…')
  const r = await call('POST', {
    ...(parseFlag(argv, '--journey') ? { journeyId: parseFlag(argv, '--journey') } : {}),
    ...(parseFlag(argv, '--page') ? { pageId: parseFlag(argv, '--page') } : {}),
    fullLength: !hasFlag(argv, '--no-full-length'),
  })
  console.info(`\n  ${r.updated ? 'Updated' : 'Shared'} "${r.title}" · ${r.screens} screens`)
  console.info(`  ${r.url}\n`)
  console.info('  Anyone with the link can view it. `layr publish` pushes later changes to it; `layr share stop` takes it down.')
}

function parseFlag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name)
  if (i === -1) return undefined
  return argv[i + 1]
}

function hasFlag(argv: string[], name: string): boolean {
  return argv.includes(name)
}

async function startCanvas(argv: string[]) {
  const { createServer } = await import('vite')
  const workspace = resolveWorkspaceRoot(parseFlag(argv, '--workspace'))
  const paths = workspacePaths(workspace)
  const preferredPort = Number(parseFlag(argv, '--port') || 5173)
  // --lan: reachable from a phone on the same Wi-Fi (other devices need the preview token).
  const host = parseFlag(argv, '--host') || (hasFlag(argv, '--lan') ? '0.0.0.0' : '127.0.0.1')
  const openBrowser = !hasFlag(argv, '--no-open')

  process.env.LAYR_WORKSPACE = workspace

  console.info(`[layr] project  ${paths.workspaceRoot}`)
  console.info(`[layr] data     ${paths.layrDir}`)

  const server = await createServer({
    configFile: path.join(pkgRoot, 'vite.config.ts'),
    root: pkgRoot,
    server: {
      host,
      port: preferredPort,
      strictPort: false,
      open: openBrowser,
    },
  })

  await server.listen()

  const localUrl =
    server.resolvedUrls?.local[0]?.replace(/\/$/, '') ||
    `http://${host}:${preferredPort}`
  const port = Number(new URL(localUrl).port || preferredPort)

  const runtime: LayrRuntime = {
    version: 1,
    url: localUrl,
    port,
    host,
    pid: process.pid,
    workspace: paths.workspaceRoot,
    startedAt: new Date().toISOString(),
  }
  writeRuntime(paths, runtime)

  console.info('')
  console.info(`  Layr is running for this project`)
  console.info(`  Canvas   ${localUrl}`)
  console.info(`  Runtime  ${paths.runtimePath}`)
  console.info(`  MCP      from this project:  layr mcp`)
  console.info(
    host === '127.0.0.1' || host === 'localhost'
      ? `  Device   layr start --lan to preview on a phone`
      : `  Device   Preview on device (canvas toolbar) shows a QR code`,
  )
  console.info('')

  const shutdown = async () => {
    clearRuntime(paths)
    try {
      await server.close()
    } catch {
      // ignore
    }
    process.exit(0)
  }
  process.on('exit', () => clearRuntime(paths))
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
  printHelp()
  process.exit(0)
}

if (cmd === 'init') {
  const argv = args.slice(1)
  try {
    const root = resolveWorkspaceRoot(parseFlag(argv, '--workspace'))
    runInit(root, parseAgents(parseFlag(argv, '--agent'), root), hasFlag(argv, '--force'))
  } catch (err) {
    console.error(`[layr] init failed: ${(err as Error).message}`)
    process.exit(1)
  }
  if (hasFlag(argv, '--no-start')) {
    console.info('\n  Next: layr start, then open your agent in this folder.')
    process.exit(0)
  }
  console.info('')
  void startCanvas(argv).catch((err: Error) => {
    console.error(`[layr] failed to start: ${err.message}`)
    process.exit(1)
  })
} else if (cmd === 'start' || cmd === 'serve') {
  void startCanvas(args.slice(1)).catch((err: Error) => {
    console.error(`[layr] failed to start: ${err.message}`)
    process.exit(1)
  })
} else if (cmd === 'import') {
  void runImport(args.slice(1)).catch((err: Error) => {
    console.error(`[layr] import failed: ${err.message}`)
    process.exit(1)
  })
} else if (cmd === 'share' || cmd === 'publish') {
  void runShare(cmd === 'publish' ? ['publish', ...args.slice(1)] : args.slice(1)).catch((err: Error) => {
    console.error(`[layr] share failed: ${err.message}`)
    process.exit(1)
  })
} else if (cmd === 'mcp') {
  // Keep cwd as the product project so runtime.json is found.
  const mcpEntry = path.join(pkgRoot, 'mcp/server.ts')
  const tsxBin = path.join(pkgRoot, 'node_modules/tsx/dist/cli.mjs')
  const child = spawn(process.execPath, [tsxBin, mcpEntry], {
    cwd: process.cwd(),
    env: process.env,
    stdio: 'inherit',
  })
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const
  for (const sig of signals) {
    process.on(sig, () => {
      if (child.exitCode === null && child.signalCode === null) child.kill(sig)
    })
  }
  child.on('exit', (code, signal) => {
    if (signal) {
      for (const sig of signals) process.removeAllListeners(sig)
      process.kill(process.pid, signal)
      return
    }
    process.exit(code ?? 1)
  })
} else {
  console.error(`Unknown command: ${cmd}`)
  printHelp()
  process.exit(1)
}
