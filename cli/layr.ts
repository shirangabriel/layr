#!/usr/bin/env node
/**
 * Layr CLI — design software for any product repo.
 *
 *   cd ProjectA && layr start     # browser + server bound to this project
 *   layr mcp                      # agent bridge → ProjectA/.layr/runtime.json
 */
import { spawn } from 'node:child_process'
import path from 'node:path'
import {
  clearRuntime,
  packageRoot,
  resolveWorkspaceRoot,
  workspacePaths,
  writeRuntime,
  type LayrRuntime,
} from '../src/workspace.ts'

const pkgRoot = packageRoot()
const args = process.argv.slice(2)
const cmd = args[0] ?? 'help'

function printHelp() {
  console.log(`Layr — UI/UX design tool for agents

Typical flow:

  cd ProjectA
  layr start              # opens canvas for ProjectA
  # In Cursor on ProjectA, MCP "layr mcp" attaches to that instance

  cd ../ProjectB
  layr start --port 5180  # separate instance for ProjectB

Commands:
  layr start [--port <n>] [--host <host>] [--workspace <path>] [--no-open]
  layr mcp
  layr help

Environment:
  LAYR_WORKSPACE   Project root (default: current directory)
  LAYR_URL         Override canvas URL for MCP (else .layr/runtime.json)
`)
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
  const host = parseFlag(argv, '--host') || '127.0.0.1'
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

if (cmd === 'start' || cmd === 'serve') {
  void startCanvas(args.slice(1)).catch((err: Error) => {
    console.error(`[layr] failed to start: ${err.message}`)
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
  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal)
    process.exit(code ?? 1)
  })
} else {
  console.error(`Unknown command: ${cmd}`)
  printHelp()
  process.exit(1)
}
