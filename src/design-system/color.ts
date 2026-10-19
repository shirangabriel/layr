/** Relative luminance (sRGB), 0–1. */
export function relativeLuminance(hex: string): number {
  const raw = hex.replace('#', '').trim()
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw
  if (full.length !== 6) return 0
  const n = Number.parseInt(full, 16)
  if (Number.isNaN(n)) return 0
  const channels = [n >> 16, (n >> 8) & 0xff, n & 0xff].map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

/** White or near-black ink for text on a primary fill. */
export function onPrimaryFor(hex: string, explicit?: string): string {
  if (explicit) return explicit
  return relativeLuminance(hex) > 0.45 ? '#1C1B1F' : '#FFFFFF'
}

export function normalizeHex(hex: string): string {
  const raw = hex.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toUpperCase()
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    const body = raw
      .slice(1)
      .split('')
      .map((c) => c + c)
      .join('')
    return `#${body.toUpperCase()}`
  }
  return raw
}
