import type { DesignSystemAdapter, DesignSystemPack, PrimarySwatch } from '../types.js'

/** Material 3–inspired seed / brand colors for mockups. */
const MATERIAL_PRIMARIES: PrimarySwatch[] = [
  { id: 'purple', label: 'Purple', value: '#6750A4' },
  { id: 'blue', label: 'Blue', value: '#0061A4' },
  { id: 'cyan', label: 'Cyan', value: '#006876' },
  { id: 'teal', label: 'Teal', value: '#006A60' },
  { id: 'green', label: 'Green', value: '#006E1C' },
  { id: 'yellow', label: 'Yellow', value: '#7D5800', onPrimary: '#FFFFFF' },
  { id: 'orange', label: 'Orange', value: '#8B5000' },
  { id: 'red', label: 'Red', value: '#B3261E' },
  { id: 'pink', label: 'Pink', value: '#B3265A' },
  { id: 'brown', label: 'Brown', value: '#7A5900' },
]

/** Material 3–inspired adapter (approximation for mockups). */
export const materialAdapter: DesignSystemAdapter = {
  id: 'material',
  name: 'Material Design',
  adapt(): DesignSystemPack {
    const primary = MATERIAL_PRIMARIES[0]!
    return {
      id: 'material',
      name: 'Material Design',
      adapterId: 'material',
      recommendedPrimaries: MATERIAL_PRIMARIES,
      tokens: {
        fontFamily: "'Roboto', 'Helvetica Neue', sans-serif",
        googleFontId: 'roboto',
        color: {
          primary: primary.value,
          onPrimary: '#FFFFFF',
          surface: '#FFFBFE',
          onSurface: '#1C1B1F',
          onSurfaceVariant: '#49454F',
          outline: '#79747E',
          fieldBackground: '#E7E0EC',
          placeholder: '#49454F',
          imagePlaceholder: '#E8DEF8',
          imagePlaceholderBorder: '#CAC4D0',
          imageCaption: primary.value,
          secondary: '#625B71',
          onSecondary: '#FFFFFF',
          tertiary: '#7D5260',
          onTertiary: '#FFFFFF',
          primaryContainer: '#EADDFF',
          onPrimaryContainer: '#21005D',
          secondaryContainer: '#E8DEF8',
          onSecondaryContainer: '#1D192B',
          surfaceContainerLow: '#F7F2FA',
          surfaceContainer: '#F3EDF7',
          surfaceContainerHigh: '#ECE6F0',
          outlineVariant: '#CAC4D0',
          error: '#D92D20',
          onError: '#FFFFFF',
          errorContainer: '#F9DEDC',
          onErrorContainer: '#410E0B',
          success: '#1B7F45',
          onSuccess: '#FFFFFF',
          warning: '#F79009',
          onWarning: '#000000',
        },
        radius: {
          button: 20,
          field: 4,
          image: 12,
          card: 16,
          chip: 8,
          sheet: 28,
        },
        elevation: {
          0: 'none',
          1: '0 1px 2px rgba(0,0,0,.3), 0 1px 3px 1px rgba(0,0,0,.15)',
          2: '0 1px 2px rgba(0,0,0,.3), 0 2px 6px 2px rgba(0,0,0,.15)',
          3: '0 1px 3px rgba(0,0,0,.3), 0 4px 8px 3px rgba(0,0,0,.15)',
        },
        typography: {
          labelFontSize: 16,
          labelFontWeight: 400,
          buttonFontSize: 14,
          buttonFontWeight: 500,
          fieldFontSize: 16,
          // Material 3 type scale: display small, headline medium, title large,
          // body large, label large, body small.
          scale: {
            display: { size: 36, weight: 400, lineHeight: 44 },
            title: { size: 28, weight: 400, lineHeight: 36 },
            headline: { size: 22, weight: 400, lineHeight: 28 },
            body: { size: 16, weight: 400, lineHeight: 24, letterSpacing: 0.5 },
            label: { size: 14, weight: 500, lineHeight: 20, letterSpacing: 0.1 },
            caption: { size: 12, weight: 400, lineHeight: 16, letterSpacing: 0.4 },
          },
        },
        touchTarget: 48,
        // Material 3 scrim: black at 32%.
        scrim: { color: '#000000', opacity: 0.32, blur: 0 },
        button: {
          height: 40,
          borderWidth: 0,
        },
        field: {
          height: 56,
          borderWidth: 0,
          style: 'filled',
        },
        card: { style: 'filled' },
      },
    }
  },
}
