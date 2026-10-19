import type { DesignSystemAdapter, DesignSystemPack } from '../types'

/** Material 3–inspired adapter (approximation for mockups). */
export const materialAdapter: DesignSystemAdapter = {
  id: 'material',
  name: 'Material Design',
  adapt(): DesignSystemPack {
    return {
      id: 'material',
      name: 'Material Design',
      adapterId: 'material',
      tokens: {
        fontFamily: "'Roboto', 'Helvetica Neue', sans-serif",
        googleFontId: 'roboto',
        color: {
          primary: '#6750A4',
          onPrimary: '#FFFFFF',
          surface: '#FFFBFE',
          onSurface: '#1C1B1F',
          onSurfaceVariant: '#49454F',
          outline: '#79747E',
          fieldBackground: '#E7E0EC',
          placeholder: '#49454F',
          imagePlaceholder: '#E8DEF8',
          imagePlaceholderBorder: '#CAC4D0',
          imageCaption: '#6750A4',
        },
        radius: {
          button: 20,
          field: 4,
          image: 12,
        },
        typography: {
          labelFontSize: 16,
          labelFontWeight: 400,
          buttonFontSize: 14,
          buttonFontWeight: 500,
          fieldFontSize: 16,
        },
        button: {
          height: 40,
        },
        field: {
          height: 56,
          borderWidth: 0,
        },
      },
    }
  },
}
