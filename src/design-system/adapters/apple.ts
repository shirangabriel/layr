import type { DesignSystemAdapter, DesignSystemPack } from '../types'

/** Apple HIG–inspired adapter (approximation for mockups). */
export const appleAdapter: DesignSystemAdapter = {
  id: 'apple',
  name: 'Apple HIG',
  adapt(): DesignSystemPack {
    return {
      id: 'apple',
      name: 'Apple HIG',
      adapterId: 'apple',
      tokens: {
        // Inter stands in for SF Pro (not on Google Fonts)
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        googleFontId: 'inter',
        color: {
          primary: '#007AFF',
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
        },
        field: {
          height: 44,
          borderWidth: 0,
        },
      },
    }
  },
}
