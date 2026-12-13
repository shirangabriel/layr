/**
 * `layr init` — connect a product repo to Layr, for any agent.
 *
 * Writes (idempotently, never clobbering other entries):
 *   AGENTS.md          Layr section between <!-- layr:start/end --> markers
 *   CLAUDE.md          `@AGENTS.md` import (Claude Code)
 *   .mcp.json          Claude Code MCP entry
 *   .cursor/mcp.json   Cursor MCP entry   (if .cursor/ exists or --agent cursor)
 *   .zed/settings.json Zed context server (if .zed/ exists or --agent zed)
 *   .claude/skills/layr, .cursor/skills/layr   the Layr skill (workflow for design sessions)
 *   .gitignore         ephemeral .layr/runtime.json + .layr/state/
 */
import fs from 'node:fs'
import path from 'node:path'
import { packageRoot } from '../src/workspace.ts'

export const AGENTS = ['claude', 'cursor', 'zed', 'codex'] as const
export type Agent = (typeof AGENTS)[number]

type McpCommand = { command: string; args: string[] }
type Status = 'created' | 'updated' | 'unchanged' | 'skipped' | 'manual'
type Report = { file: string; status: Status; note?: string }

const BLOCK_START = '<!-- layr:start -->'
const BLOCK_END = '<!-- layr:end -->'

const AGENTS_BLOCK = `${BLOCK_START}
## Design with Layr

This project's UI is designed in **Layr**. Design data lives in \`.layr/\`.

- Start the canvas with \`layr start\` and keep it running.
- Use the \`layr_*\` MCP tools to read and edit screens (the \`layr\` skill has the session workflow). The Layr server sends its full design rules (spacing, device chrome, platforms, icons) when you connect.
- Work wireframe first, then hi-fi once the flows are approved.
- When the user says "this" or "selected", read the canvas selection first.
${BLOCK_END}`

const GITIGNORE_LINES = ['.layr/runtime.json', '.layr/state/']

function onPath(bin: string): boolean {
  const exts = process.platform === 'win32' ? ['.cmd', '.exe', ''] : ['']
  return (process.env.PATH ?? '')
    .split(path.delimiter)
    .some((dir) => exts.some((ext) => dir && fs.existsSync(path.join(dir, bin + ext))))
}

/** Prefer `layr mcp` from PATH; fall back to this install's absolute path. */
function mcpCommand(): { cmd: McpCommand; portable: boolean } {
  if (onPath('layr')) return { cmd: { command: 'layr', args: ['mcp'] }, portable: true }
  return {
    cmd: { command: 'node', args: [path.join(packageRoot(), 'cli/run.mjs'), 'mcp'] },
    portable: false,
  }
}

function rel(root: string, file: string) {
  return path.relative(root, file) || file
}

function writeIfChanged(file: string, next: string): Status {
  const exists = fs.existsSync(file)
  if (exists && fs.readFileSync(file, 'utf8') === next) return 'unchanged'
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, next, 'utf8')
  return exists ? 'updated' : 'created'
}

function upsertAgentsMd(root: string): Report {
  const file = path.join(root, 'AGENTS.md')
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  let next: string
  if (current === null) {
    next = `# Agent instructions\n\n${AGENTS_BLOCK}\n`
  } else {
    const start = current.indexOf(BLOCK_START)
    const end = current.indexOf(BLOCK_END)
    next =
      start !== -1 && end > start
        ? current.slice(0, start) + AGENTS_BLOCK + current.slice(end + BLOCK_END.length)
        : `${current.replace(/\s*$/, '')}\n\n${AGENTS_BLOCK}\n`
  }
  return { file: rel(root, file), status: writeIfChanged(file, next) }
}

function upsertClaudeMd(root: string): Report {
  const file = path.join(root, 'CLAUDE.md')
  if (!fs.existsSync(file)) {
    return { file: 'CLAUDE.md', status: writeIfChanged(file, '@AGENTS.md\n') }
  }
  const current = fs.readFileSync(file, 'utf8')
  if (current.includes('AGENTS.md')) return { file: 'CLAUDE.md', status: 'unchanged' }
  return {
    file: 'CLAUDE.md',
    status: writeIfChanged(file, `${current.replace(/\s*$/, '')}\n\n@AGENTS.md\n`),
  }
}

/**
 * Merge `entry` into `<file>[key].layr`. Leaves other servers alone; keeps an
 * existing, different `layr` entry unless `force`.
 */
function upsertJsonServer(
  root: string,
  file: string,
  key: string,
  entry: Record<string, unknown>,
  force: boolean,
): Report {
  const name = rel(root, file)
  let doc: Record<string, unknown> = {}
  if (fs.existsSync(file)) {
    try {
      doc = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    } catch {
      return {
        file: name,
        status: 'manual',
        note: `not plain JSON; add under "${key}": ${JSON.stringify({ layr: entry })}`,
      }
    }
  }
  const servers = { ...((doc[key] as Record<string, unknown>) ?? {}) }
  if (servers.layr && JSON.stringify(servers.layr) !== JSON.stringify(entry) && !force) {
    return { file: name, status: 'skipped', note: 'existing "layr" entry kept (use --force)' }
  }
  servers.layr = entry
  doc[key] = servers
  return { file: name, status: writeIfChanged(file, `${JSON.stringify(doc, null, 2)}\n`) }
}

/** Marks a skill copy `layr init` may overwrite; without it the user's edits are kept. */
const SKILL_MARKER = '<!-- managed by layr init: delete this line to keep your own edits -->'

/** Copy Layr's skill to `<dir>/layr/SKILL.md`, updating earlier managed copies. */
function upsertSkill(root: string, dir: string, force: boolean): Report {
  const file = path.join(root, dir, 'layr', 'SKILL.md')
  const name = rel(root, file)
  const source = path.join(packageRoot(), 'skills', 'layr', 'SKILL.md')
  if (!fs.existsSync(source)) return { file: name, status: 'skipped', note: `missing ${source}` }
  const next = `${fs.readFileSync(source, 'utf8').replace(/\s*$/, '')}\n\n${SKILL_MARKER}\n`
  if (fs.existsSync(file) && !force && !fs.readFileSync(file, 'utf8').includes(SKILL_MARKER)) {
    return { file: name, status: 'skipped', note: 'edited copy kept (use --force)' }
  }
  return { file: name, status: writeIfChanged(file, next) }
}

function upsertGitignore(root: string): Report {
  const file = path.join(root, '.gitignore')
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  const have = new Set(current.split(/\r?\n/).map((l) => l.trim()))
  const missing = GITIGNORE_LINES.filter((l) => !have.has(l))
  if (missing.length === 0) return { file: '.gitignore', status: 'unchanged' }
  const prefix = current && !current.endsWith('\n') ? `${current}\n` : current
  const next = `${prefix}${prefix ? '\n' : ''}# Layr (ephemeral runtime)\n${missing.join('\n')}\n`
  return { file: '.gitignore', status: writeIfChanged(file, next) }
}

export function detectAgents(root: string): Agent[] {
  const found: Agent[] = ['claude']
  if (fs.existsSync(path.join(root, '.cursor'))) found.push('cursor')
  if (fs.existsSync(path.join(root, '.zed'))) found.push('zed')
  return found
}

export function parseAgents(value: string | undefined, root: string): Agent[] {
  if (!value) return detectAgents(root)
  if (value === 'all') return [...AGENTS]
  const list = value.split(',').map((s) => s.trim()) as Agent[]
  const bad = list.filter((a) => !AGENTS.includes(a))
  if (bad.length) throw new Error(`unknown agent: ${bad.join(', ')} (use ${AGENTS.join(', ')}, all)`)
  return list
}

export function runInit(root: string, agents: Agent[], force = false): void {
  const { cmd, portable } = mcpCommand()
  const reports: Report[] = []

  fs.mkdirSync(path.join(root, '.layr'), { recursive: true })
  reports.push(upsertAgentsMd(root))

  for (const agent of agents) {
    if (agent === 'claude') {
      reports.push(upsertClaudeMd(root))
      reports.push(upsertJsonServer(root, path.join(root, '.mcp.json'), 'mcpServers', { ...cmd }, force))
      reports.push(upsertSkill(root, '.claude/skills', force))
    } else if (agent === 'cursor') {
      reports.push(
        upsertJsonServer(root, path.join(root, '.cursor/mcp.json'), 'mcpServers', { ...cmd }, force),
      )
      reports.push(upsertSkill(root, '.cursor/skills', force))
    } else if (agent === 'zed') {
      reports.push(
        upsertJsonServer(
          root,
          path.join(root, '.zed/settings.json'),
          'context_servers',
          { source: 'custom', ...cmd, env: {} },
          force,
        ),
      )
    } else if (agent === 'codex') {
      reports.push({
        file: '~/.codex/config.toml',
        status: 'manual',
        note: `Codex config is global; run: codex mcp add layr -- ${[cmd.command, ...cmd.args].join(' ')}`,
      })
    }
  }

  reports.push(upsertGitignore(root))

  console.info(`[layr] init  ${root}`)
  for (const r of reports) {
    console.info(`  ${r.status.padEnd(9)} ${r.file}${r.note ? `  — ${r.note}` : ''}`)
  }
  if (!portable) {
    console.warn(
      '\n  note: `layr` is not on PATH, so MCP config uses an absolute path to this install.' +
        '\n        Run `npm link` in the Layr repo to make it portable, then `layr init --force`.',
    )
  }
}
