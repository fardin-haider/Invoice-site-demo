import { expect, it } from 'vitest'
import { calculateLine } from '../src/lib/money'
import {
  formatQuantity,
  hasInclusiveDiscount,
  lineAmount,
} from '../src/features/invoices/pdf/presentation'
import { pdfFixture } from './pdf-fixture'

it.each([
  ['1.000', '1'],
  ['1.500', '1.5'],
  ['2.250', '2.25'],
  ['100.000', '100'],
  ['0.010', '0.01'],
  ['1.001', '1.001'],
  [2.25, '2.25'],
  [1, '1'],
])('formats quantity %s as %s without rounding', (input, expected) => {
  expect(formatQuantity(input)).toBe(expected)
})

it.each([
  [false, '100.00', '0', 10000, 11500],
  [false, '100.00', '10', 9000, 10350],
  [true, '115.00', '0', 11500, 11500],
  [true, '115.00', '10', 10350, 10350],
  [false, '100.00', '100', 0, 0],
  [true, '115.00', '100', 0, 0],
])(
  'shows the correct Amount for inclusive=%s, price=%s, discount=%s',
  (inclusive, price, discount, amount, total) => {
    const calculated = calculateLine({
      quantity: '1',
      unit_price: price,
      discount_type: 'percent',
      discount_value: discount,
      tax_rate_bps: 1500,
      tax_inclusive: inclusive,
    })
    expect(lineAmount({ ...calculated, tax_inclusive: inclusive })).toBe(amount)
    expect(calculated.total_minor).toBe(total)
  },
)

it('keeps the per-line rounded exclusive tax out of the displayed amount', () => {
  const calculated = calculateLine({
    quantity: '1',
    unit_price: '0.01',
    discount_type: 'fixed',
    discount_value: '0',
    tax_rate_bps: 5000,
    tax_inclusive: false,
  })
  expect(calculated.tax_minor).toBe(1)
  expect(lineAmount({ ...calculated, tax_inclusive: false })).toBe(1)
  expect(calculated.total_minor).toBe(2)
})

it('shows the discount footnote only for a discounted inclusive-tax line', () => {
  const line = pdfFixture.items[0]
  expect(hasInclusiveDiscount([])).toBe(false)
  expect(hasInclusiveDiscount([{ ...line, tax_inclusive: true }])).toBe(false)
  expect(hasInclusiveDiscount([{ ...line, discount_minor: 100 }])).toBe(false)
  expect(
    hasInclusiveDiscount([
      { ...line, discount_minor: 100 },
      { ...line, tax_inclusive: true },
    ]),
  ).toBe(false)
  expect(
    hasInclusiveDiscount([
      { ...line, tax_inclusive: true, discount_minor: 100, tax_rate_bps: 0 },
    ]),
  ).toBe(false)
  expect(
    hasInclusiveDiscount([
      { ...line, tax_inclusive: true, discount_minor: 100 },
    ]),
  ).toBe(true)
})
