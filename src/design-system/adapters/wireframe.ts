import type { DesignSystemAdapter, DesignSystemPack, PrimarySwatch } from '../types'

/** Grayscale ink values for low-fidelity wireframes. */
const WIREFRAME_PRIMARIES: PrimarySwatch[] = [
  { id: 'ink', label: 'Ink', value: '#111111' },
  { id: 'charcoal', label: 'Charcoal', value: '#333333' },
  { id: 'slate', label: 'Slate', value: '#555555' },
  { id: 'gray', label: 'Gray', value: '#777777' },
]

/**
 * Low-fidelity / wireframe adapter — grayscale, sharp corners, outlined fields.
 * Primary CTAs fill with ink; secondary actions read as outlined boxes.
 */
export const wireframeAdapter: DesignSystemAdapter = {
  id: 'wireframe',
  name: 'Wireframe',
  adapt(): DesignSystemPack {
    const primary = WIREFRAME_PRIMARIES[0]!
    return {
      id: 'wireframe',
      name: 'Wireframe',
      adapterId: 'wireframe',
      recommendedPrimaries: WIREFRAME_PRIMARIES,
      tokens: {
        fontFamily: "system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif",
        color: {
          primary: primary.value,
          onPrimary: '#FFFFFF',
          surface: '#FFFFFF',
          onSurface: '#111111',
          onSurfaceVariant: '#666666',
          outline: '#111111',
          fieldBackground: '#FFFFFF',
          placeholder: '#888888',
          imagePlaceholder: '#F2F2F2',
          imagePlaceholderBorder: '#111111',
          imageCaption: '#666666',
          secondary: '#555555',
          onSecondary: '#FFFFFF',
          tertiary: '#777777',
          onTertiary: '#FFFFFF',
          primaryContainer: '#F2F2F2',
          onPrimaryContainer: '#111111',
          secondaryContainer: '#F2F2F2',
          onSecondaryContainer: '#111111',
          surfaceContainerLow: '#FFFFFF',
          surfaceContainer: '#F4F4F4',
          surfaceContainerHigh: '#F2F2F2',
          outlineVariant: '#CCCCCC',
          error: '#D92D20',
          onError: '#FFFFFF',
          errorContainer: '#F9DEDC',
          onErrorContainer: '#410E0B',
          success: '#12B76A',
          onSuccess: '#FFFFFF',
          warning: '#F79009',
          onWarning: '#000000',
        },
        radius: {
          button: 2,
          field: 2,
          image: 2,
          card: 2,
          chip: 2,
          sheet: 2,
        },
        elevation: {
          0: 'none',
          1: '0 1px 0 #111111',
          2: '0 2px 0 #111111',
          3: '0 3px 0 #111111',
        },
        typography: {
          labelFontSize: 16,
          labelFontWeight: 400,
          buttonFontSize: 15,
          buttonFontWeight: 600,
          fieldFontSize: 16,
          scale: {
            display: { size: 34, weight: 700, lineHeight: 39 },
            title: { size: 28, weight: 700, lineHeight: 34 },
            headline: { size: 20, weight: 600, lineHeight: 26 },
            body: { size: 16, weight: 400, lineHeight: 23 },
            label: { size: 14, weight: 500, lineHeight: 19 },
            caption: { size: 12, weight: 400, lineHeight: 16 },
          },
        },
        touchTarget: 44,
        scrim: { color: '#2B2A27', opacity: 0.12, blur: 0 },
        button: {
          height: 44,
          borderWidth: 1.5,
        },
        field: {
          height: 44,
          borderWidth: 1.5,
          style: 'outlined',
        },
        card: { style: 'outlined' },
      },
    }
  },
}
