import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { materialAdapter } from '../src/design-system/adapters/material'
import { renderHifi } from '../src/elements/tree/hifi'
import { renderSketch } from '../src/elements/tree/sketch'
import type { Frame } from '../src/elements/tree/shared'

const tokens = materialAdapter.adapt().tokens
const frame: Frame = (content, style) => createElement('div', { style }, content)

for (const [fidelity, render] of [['hifi', renderHifi], ['sketch', renderSketch]] as const) {
  const renderField = (kind: string, value: string, placeholder?: string) => renderToStaticMarkup(render(
    { id: 'example', component: 'TextField', kind, value, placeholder },
    { t: tokens, font: 'sans-serif', sketch: fidelity === 'sketch', wire: false, gridColumns: 4, fullLength: true },
    frame,
    () => [],
    'column',
  ))

  test(`${fidelity} wraps multiline values and placeholders without fixing the height`, () => {
    for (const [value, placeholder] of [['Line one\nLine two', ''], ['', 'A very long placeholder']]) {
      const html = renderField('multiline', value, placeholder)
      assert.match(html, /(?:^|[;" ])min-height:96px/)
      assert.doesNotMatch(html, /(?:^|[;" ])height:96px/)
      assert.match(html, /white-space:pre-wrap/)
      assert.match(html, /overflow-wrap:anywhere/)
      assert.doesNotMatch(html, /text-overflow:ellipsis/)
      assert.ok(html.includes(value || placeholder))
    }
  })

  test(`${fidelity} continues to ellipsize single-line values`, () => {
    const html = renderField('text', 'single line')
    assert.match(html, /white-space:nowrap/)
    assert.match(html, /text-overflow:ellipsis/)
    assert.doesNotMatch(html, /overflow-wrap:anywhere/)
  })
}
