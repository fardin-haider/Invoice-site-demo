import React from 'react'
import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SampleDataFooter } from '../src/components/SampleDataFooter'

it('shows only the small sample-data reset footer note', () => {
  const markup = renderToStaticMarkup(<SampleDataFooter />)
  expect(markup).toContain('<footer')
  expect(markup).toContain('Sample data, resets nightly')
  expect(markup).not.toContain('demo')
})
