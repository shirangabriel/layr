#!/usr/bin/env node
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const pkgRoot = path.resolve(dir, '..')
const tsx = path.join(pkgRoot, 'node_modules/tsx/dist/cli.mjs')
const entry = path.join(dir, 'layr.ts')

// Preserve the directory the user ran `layr` from (e.g. ProjectA).
const projectCwd = process.cwd()
const env = {
  ...process.env,
  LAYR_WORKSPACE: process.env.LAYR_WORKSPACE || projectCwd,
}

const child = spawn(
  process.execPath,
  [tsx, entry, ...process.argv.slice(2)],
  {
    // Stay in the product project so relative paths / MCP discovery match cwd.
    cwd: projectCwd,
    env,
    stdio: 'inherit',
  },
)

// Forward termination signals so the server isn't orphaned (MCP hosts and
// process managers send these to this wrapper only, not the process group).
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP']
for (const sig of SIGNALS) {
  process.on(sig, () => {
    if (child.exitCode === null && child.signalCode === null) child.kill(sig)
  })
}

child.on('exit', (code, signal) => {
  if (signal) {
    for (const sig of SIGNALS) process.removeAllListeners(sig)
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 1)
})
