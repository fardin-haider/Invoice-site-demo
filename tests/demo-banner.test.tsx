import React from 'react'
import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DemoBanner } from '../src/components/DemoBanner'

it('warns all demo visitors that data resets nightly and should be synthetic', () => {
  const markup = renderToStaticMarkup(<DemoBanner />)
  expect(markup).toContain('role="status"')
  expect(markup).toContain('Demo – data resets nightly.')
  expect(markup).toContain('Use synthetic data only.')
})
