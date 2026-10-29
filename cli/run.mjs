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
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  process.exit(code ?? 1)
})
