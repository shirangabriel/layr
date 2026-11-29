/**
 * In wireframe fidelity, screens render with the sketch pack (paper, graphite,
 * handwriting font) no matter which design system is chosen for hi-fi. The
 * toolbar keeps showing the chosen system.
 */
import { useMemo, type ReactNode } from 'react'
import { PackOverride } from '../../design-system/DesignSystemContext'
import { ensureGoogleFontLoaded } from '../../design-system/fonts'
import { getDesignSystem } from '../../design-system/registry'
import { SKETCH_FONT, SKETCH_FONT_ID, SKETCH_INK, SKETCH_PAPER } from './sketch-tokens'

export function SketchPackOverride({ active, children }: { active: boolean; children: ReactNode }) {
  const pack = useMemo(() => {
    const base = getDesignSystem('wireframe')
    if (!base) return null
    return {
      ...base,
      id: 'sketch',
      name: 'Sketch',
      tokens: {
        ...base.tokens,
        fontFamily: SKETCH_FONT,
        color: { ...base.tokens.color, surface: SKETCH_PAPER, onSurface: SKETCH_INK, primary: SKETCH_INK, outline: SKETCH_INK },
      },
    }
  }, [])
  if (!active || !pack) return <>{children}</>
  ensureGoogleFontLoaded({ id: SKETCH_FONT_ID, family: 'Architects Daughter', googleFamily: 'Architects+Daughter', weights: '400' })
  return (
    <PackOverride pack={pack} fontFamily={SKETCH_FONT}>
      {children}
    </PackOverride>
  )
}
