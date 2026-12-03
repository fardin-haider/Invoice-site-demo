import React from 'react'
import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { StatusWatermark, WATERMARK_STYLES, WATERMARK_ROTATION, type ComputedStatus } from '../src/features/invoices/StatusWatermark'
import { settlement } from '../src/lib/finance'

it.each(Object.keys(WATERMARK_STYLES) as ComputedStatus[])('renders the %s computed status without recalculation', status => {
  const markup = renderToStaticMarkup(<StatusWatermark status={status} />)
  const style = WATERMARK_STYLES[status]
  expect(markup).toContain(`>${status.toUpperCase()}</text>`)
  expect(markup).toContain(`fill="${style.color}"`)
  expect(markup).toContain(`opacity="${style.opacity}"`)
  expect(markup.match(/<rect /g)).toHaveLength(2)
  expect(markup).toContain(`rotate(${WATERMARK_ROTATION} 300 420)`)
  expect(style.opacity).toBe(status === 'paid' || status === 'void' ? 0.20 : status === 'overdue' ? 0.12 : 0.11)
})
it('reserves clear red for paid, with six distinct colors', () => {
  expect(WATERMARK_STYLES.paid.color).toBe('#d00000')
  expect(new Set(Object.values(WATERMARK_STYLES).map(s => s.color)).size).toBe(6)
})
it('changes paid to partial after a refund and preserves overdue precedence', () => {
  const compute = (refunds: number[], due: string) => settlement(10000, [10000], refunds, 'issued', due, '2026-10-19').computed_status as ComputedStatus
  expect(WATERMARK_STYLES[compute([], '2026-11-01')].label).toBe('PAID')
  expect(WATERMARK_STYLES[compute([2000], '2026-11-01')].label).toBe('PARTIAL')
  expect(WATERMARK_STYLES[compute([2000], '2026-10-18')].label).toBe('OVERDUE')
})
