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
        },
        radius: {
          button: 2,
          field: 2,
          image: 2,
        },
        typography: {
          labelFontSize: 16,
          labelFontWeight: 400,
          buttonFontSize: 15,
          buttonFontWeight: 600,
          fieldFontSize: 16,
        },
        button: {
          height: 44,
          borderWidth: 1.5,
        },
        field: {
          height: 44,
          borderWidth: 1.5,
        },
      },
    }
  },
}
