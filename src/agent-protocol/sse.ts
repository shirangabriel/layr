import type { ServerResponse } from 'node:http'
import type { ProtocolEvent } from './types.js'

type Client = {
  res: ServerResponse
  id: number
}

let nextClientId = 1
const clients = new Set<Client>()

export function addSseClient(res: ServerResponse): () => void {
  const client: Client = { res, id: nextClientId++ }
  clients.add(client)
  return () => {
    clients.delete(client)
  }
}

export function publishEvent(event: ProtocolEvent): void {
  const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
  for (const client of clients) {
    try {
      client.res.write(payload)
    } catch {
      clients.delete(client)
    }
  }
}

export function sseClientCount(): number {
  return clients.size
}
