import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  settlement,
  paymentAmount,
  refundAmount,
  sumMinor,
  positiveAmount,
  validDate,
  methodFields,
} from '../src/lib/finance'
import {
  profit,
  cashResult,
  reportAmount,
} from '../src/features/dashboard/math'
import { todayDhaka } from '../src/lib/dates'
const settle = (
  payments: number[],
  refunds: number[] = [],
  due = '2026-10-31',
) => settlement(10000, payments, refunds, 'issued', due, '2026-10-19')
afterEach(() => vi.useRealTimers())
describe('exact payment and refund arithmetic', () => {
  it('computes partial, paid, and reopened status after a refund', () => {
    expect(settle([3000])).toMatchObject({
      paid_minor: 3000,
      balance_due_minor: 7000,
      computed_status: 'partial',
    })
    expect(settle([3000, 7000])).toMatchObject({
      paid_minor: 10000,
      balance_due_minor: 0,
      computed_status: 'paid',
    })
    expect(settle([3000, 7000], [2000])).toMatchObject({
      paid_minor: 8000,
      balance_due_minor: 2000,
      computed_status: 'partial',
    })
    expect(settle([10000], [10000])).toMatchObject({
      paid_minor: 0,
      balance_due_minor: 10000,
      computed_status: 'unpaid',
    })
  })
  it('gives overdue precedence over partial, except due today and fully paid', () => {
    expect(settle([3000], [], '2026-10-18')).toMatchObject({
      computed_status: 'overdue',
      is_partial: true,
    })
    expect(settle([3000], [], '2026-10-19').computed_status).toBe('partial')
    expect(settle([10000], [], '2026-10-18').computed_status).toBe('paid')
    expect(settle([10000], [1], '2026-10-18').computed_status).toBe('overdue')
  })
  it('preserves lifecycle status and rejects overpay/overrefund', () => {
    expect(
      settlement(10000, [], [], 'draft', null, '2026-10-19').computed_status,
    ).toBe('draft')
    expect(
      settlement(10000, [10000], [10000], 'void', null, '2026-10-19')
        .computed_status,
    ).toBe('void')
    expect(() => settle([10001])).toThrow('Invalid payment balance')
    expect(() => settle([100], [101])).toThrow('Invalid payment balance')
    expect(() =>
      paymentAmount('70.01', { status: 'issued', balance_due_minor: 7000 }),
    ).toThrow('exceeds')
    expect(
      paymentAmount('70.00', { status: 'issued', balance_due_minor: 7000 }),
    ).toBe(7000)
    for (const status of ['draft', 'void'] as const)
      expect(() =>
        paymentAmount('1', { status, balance_due_minor: 100 }),
      ).toThrow('issued')
    expect(refundAmount('10.01', 1001)).toBe(1001)
    expect(() => refundAmount('10.02', 1001)).toThrow('exceeds')
  })
  it('never rounds user inputs or silently overflows; sums before final range validation', () => {
    for (const value of ['0', '-1', '1.001', 'NaN', '1e2', '90071992547409.92'])
      expect(() => positiveAmount(value)).toThrow()
    expect(positiveAmount('0.01')).toBe(1)
    expect(sumMinor([Number.MAX_SAFE_INTEGER, 1, -1])).toBe(
      Number.MAX_SAFE_INTEGER,
    )
    expect(() => sumMinor([Number.MAX_SAFE_INTEGER, 1])).toThrow('range')
    expect(() => sumMinor([0.1])).toThrow('integer')
    expect(
      settlement(
        Number.MAX_SAFE_INTEGER,
        [Number.MAX_SAFE_INTEGER],
        [1],
        'issued',
        null,
        '2026-10-19',
      ).balance_due_minor,
    ).toBe(1)
  })
})
it('profit excludes tax and differs from cash; losses stay signed', () => {
  // 100.00 subtotal - 10.00 discount + 13.50 tax = 103.50 invoice.
  const pretax = 10000 - 1000
  expect(profit(pretax, 2000)).toBe(7000)
  expect(cashResult(5000 - 1000, 2000)).toBe(2000)
  expect(profit(pretax, 10000)).toBe(-1000)
  expect(cashResult(-100, 2000)).toBe(-2100)
  expect(() =>
    profit(Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER),
  ).toThrow('range')
  expect(reportAmount('9007199254740991')).toBe(Number.MAX_SAFE_INTEGER)
  expect(() => reportAmount('9007199254740992')).toThrow('range')
  expect(() => reportAmount(1.5)).toThrow('Invalid')
})
it('Dhaka date crosses month boundary at 18:00 UTC regardless of host timezone', () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-31T17:59:59Z'))
  expect(todayDhaka()).toBe('2026-10-31')
  vi.setSystemTime(new Date('2026-10-31T18:00:00Z'))
  expect(todayDhaka()).toBe('2026-11-01')
})
it('validates real dates and custom method labels', () => {
  expect(validDate('2028-02-29')).toBe('2028-02-29')
  for (const d of ['2026-02-29', '2026-02-30', '2026-13-01', ''])
    expect(() => validDate(d)).toThrow()
  expect(() => methodFields('custom', '  ')).toThrow('label')
  expect(() => methodFields('card', '')).toThrow('method')
  expect(methodFields('custom', ' Cheque ')).toEqual({
    method: 'custom',
    custom_method_label: 'Cheque',
  })
})
