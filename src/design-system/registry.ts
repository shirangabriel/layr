import type { DesignSystemAdapter, DesignSystemPack } from './types'

const adapters = new Map<string, DesignSystemAdapter>()
const packs = new Map<string, DesignSystemPack>()

/** Register an adapter and immediately adapt its default source into a pack. */
export function registerAdapter(adapter: DesignSystemAdapter, source?: unknown) {
  adapters.set(adapter.id, adapter)
  const pack = adapter.adapt(source)
  packs.set(pack.id, pack)
  return pack
}

/** Register a pre-built pack (e.g. future imported custom systems). */
export function registerPack(pack: DesignSystemPack) {
  packs.set(pack.id, pack)
  return pack
}

export function listDesignSystems(): DesignSystemPack[] {
  return [...packs.values()]
}

export function getDesignSystem(id: string): DesignSystemPack | undefined {
  return packs.get(id)
}

export function getAdapter(id: string): DesignSystemAdapter | undefined {
  return adapters.get(id)
}

export function listAdapters(): DesignSystemAdapter[] {
  return [...adapters.values()]
}
