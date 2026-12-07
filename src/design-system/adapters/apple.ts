import type { DesignSystemAdapter, DesignSystemPack, PrimarySwatch } from '../types.js'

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
          secondary: '#8E8E93',
          onSecondary: '#FFFFFF',
          tertiary: '#AF52DE',
          onTertiary: '#FFFFFF',
          primaryContainer: '#D6E8FF',
          onPrimaryContainer: '#003A80',
          secondaryContainer: '#E5E5EA',
          onSecondaryContainer: '#3C3C43',
          surfaceContainerLow: '#FFFFFF',
          surfaceContainer: '#FFFFFF',
          surfaceContainerHigh: '#E5E5EA',
          outlineVariant: '#E5E5EA',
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
          button: 12,
          field: 10,
          image: 16,
          card: 16,
          chip: 16,
          sheet: 12,
        },
        elevation: {
          0: 'none',
          1: '0 1px 3px rgba(0,0,0,.12)',
          2: '0 4px 12px rgba(0,0,0,.12)',
          3: '0 8px 24px rgba(0,0,0,.16)',
        },
        typography: {
          labelFontSize: 17,
          labelFontWeight: 400,
          buttonFontSize: 17,
          buttonFontWeight: 600,
          fieldFontSize: 17,
          // iOS Dynamic Type at the default (Large) size: large title and
          // title 1 (emphasized), headline, body, subheadline, caption 1.
          scale: {
            display: { size: 34, weight: 700, lineHeight: 41, letterSpacing: 0.4 },
            title: { size: 28, weight: 700, lineHeight: 34, letterSpacing: 0.38 },
            headline: { size: 17, weight: 600, lineHeight: 22, letterSpacing: -0.43 },
            body: { size: 17, weight: 400, lineHeight: 22, letterSpacing: -0.43 },
            label: { size: 15, weight: 500, lineHeight: 20, letterSpacing: -0.23 },
            caption: { size: 12, weight: 400, lineHeight: 16 },
          },
        },
        touchTarget: 44,
        // UIKit dimming view behind sheets and alerts.
        scrim: { color: '#000000', opacity: 0.4, blur: 0 },
        button: {
          height: 50,
          borderWidth: 0,
        },
        field: {
          height: 44,
          borderWidth: 0,
          style: 'filled',
        },
        card: { style: 'filled' },
      },
    }
  },
}
