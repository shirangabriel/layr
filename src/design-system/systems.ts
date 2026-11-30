/**
 * Pickable design systems, DOM-free so the server can validate project themes
 * and serve them in the catalog. Must match the adapters registered in
 * `index.ts` (checked there at startup). Wireframe is a fidelity, not listed.
 */
export const DESIGN_SYSTEMS = [
  { id: 'material', name: 'Material Design' },
  { id: 'apple', name: 'Apple HIG' },
  { id: 'custom', name: 'Custom' },
] as const

export const DESIGN_SYSTEM_IDS: string[] = DESIGN_SYSTEMS.map((d) => d.id)
