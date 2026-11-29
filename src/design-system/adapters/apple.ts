import type { DesignSystemAdapter, DesignSystemPack, PrimarySwatch } from '../types'

/** Apple HIG system / accent colors for mockups. */
const APPLE_PRIMARIES: PrimarySwatch[] = [
  { id: 'blue', label: 'Blue', value: '#007AFF' },
  { id: 'indigo', label: 'Indigo', value: '#5856D6' },
  { id: 'purple', label: 'Purple', value: '#AF52DE' },
  { id: 'pink', label: 'Pink', value: '#FF2D55' },
  { id: 'red', label: 'Red', value: '#FF3B30' },
  { id: 'orange', label: 'Orange', value: '#FF9500', onPrimary: '#000000' },
  { id: 'yellow', label: 'Yellow', value: '#FFCC00', onPrimary: '#000000' },
  { id: 'green', label: 'Green', value: '#34C759', onPrimary: '#000000' },
  { id: 'mint', label: 'Mint', value: '#00C7BE', onPrimary: '#000000' },
  { id: 'teal', label: 'Teal', value: '#30B0C7', onPrimary: '#000000' },
  { id: 'cyan', label: 'Cyan', value: '#32ADE6' },
  { id: 'gray', label: 'Gray', value: '#8E8E93' },
]

/** Apple HIG–inspired adapter (approximation for mockups). */
export const appleAdapter: DesignSystemAdapter = {
  id: 'apple',
  name: 'Apple HIG',
  adapt(): DesignSystemPack {
    const primary = APPLE_PRIMARIES[0]!
    return {
      id: 'apple',
      name: 'Apple HIG',
      adapterId: 'apple',
      recommendedPrimaries: APPLE_PRIMARIES,
      tokens: {
        // Inter stands in for SF Pro (not on Google Fonts)
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        googleFontId: 'inter',
        color: {
          primary: primary.value,
          onPrimary: '#FFFFFF',
          surface: '#F2F2F7',
          onSurface: '#000000',
          onSurfaceVariant: '#3C3C43',
          outline: '#C6C6C8',
          fieldBackground: '#FFFFFF',
          placeholder: '#3C3C4399',
          imagePlaceholder: '#E5E5EA',
          imagePlaceholderBorder: '#C6C6C8',
          imageCaption: '#8E8E93',
        },
        radius: {
          button: 12,
          field: 10,
          image: 16,
        },
        typography: {
          labelFontSize: 17,
          labelFontWeight: 400,
          buttonFontSize: 17,
          buttonFontWeight: 600,
          fieldFontSize: 17,
        },
        button: {
          height: 50,
          borderWidth: 0,
        },
        field: {
          height: 44,
          borderWidth: 0,
        },
      },
    }
  },
}
