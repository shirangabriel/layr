/** Thin HTTP client for Layr Agent Protocol v1. Log only to stderr. */

import { resolveLayrUrl } from '../src/workspace.ts'

export type LayrConfig = {
  baseUrl: string
  agentId: string
  agentName: string
}

export function loadConfig(): LayrConfig {
  // Prefer LAYR_URL; else <cwd>/.layr/runtime.json written by `layr start`.
  const baseUrl = resolveLayrUrl()
  const agentId =
    process.env.LAYR_AGENT_ID?.trim() || `layr-mcp-${process.pid}`
  const agentName = process.env.LAYR_AGENT_NAME?.trim() || 'Layr MCP'
  return { baseUrl, agentId, agentName }
}

export class LayrHttpError extends Error {
  status: number
  body: string
  constructor(status: number, body: string) {
    super(`Layr API ${status}: ${body}`)
    this.status = status
    this.body = body
  }
}

export async function layrFetch<T = unknown>(
  config: LayrConfig,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers)
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json')
  }
  headers.set('X-Layr-Agent-Id', config.agentId)

  const res = await fetch(`${config.baseUrl}${path}`, {
    ...init,
    headers,
  })
  const text = await res.text()
  if (!res.ok) {
    throw new LayrHttpError(res.status, text || res.statusText)
  }
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    return text as T
  }
}

/** Like layrFetch, but returns the raw response bytes (for PNG renders). */
export async function layrFetchBuffer(
  config: LayrConfig,
  path: string,
): Promise<Buffer> {
  const res = await fetch(`${config.baseUrl}${path}`, {
    headers: { 'X-Layr-Agent-Id': config.agentId },
  })
  if (!res.ok) throw new LayrHttpError(res.status, (await res.text()) || res.statusText)
  return Buffer.from(await res.arrayBuffer())
}
