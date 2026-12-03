import { describe, expect, it } from 'vitest'
import {
  calculateLine,
  decimalString,
  formatMoney,
  parseMoney,
  parsePercent,
  roundHalfUp,
  sumLines,
  type LineInput,
} from './money'
const line = (patch: Partial<LineInput> = {}) =>
  calculateLine({
    quantity: '1',
    unit_price: '100.00',
    discount_type: 'percent',
    discount_value: '0',
    tax_rate_bps: 1500,
    tax_inclusive: false,
    ...patch,
  })
describe('exact money and tax math', () => {
  it('parses decimals without binary float errors', () => {
    expect(parseMoney('0.29')).toBe(29)
    expect(parsePercent('7.25')).toBe(725)
    expect(decimalString(29)).toBe('0.29')
  })
  it('rejects ambiguous, negative, excessive precision and overflow input', () => {
    for (const s of [
      '-1',
      '1e3',
      '1,000',
      '',
      '.5',
      '1.005',
      'NaN',
      '90071992547409.92',
    ])
      expect(() => parseMoney(s)).toThrow()
    expect(() => parsePercent('100.01')).toThrow()
  })
  it('uses half-up at exact half ties', () => {
    expect(roundHalfUp(1n, 2n)).toBe(1n)
    expect(roundHalfUp(49n, 100n)).toBe(0n)
    expect(roundHalfUp(50n, 100n)).toBe(1n)
  })
  it('rounds quantity extensions then tax per line', () => {
    const l = line({ unit_price: '0.01', quantity: '0.5', tax_rate_bps: 5000 })
    expect(l.subtotal_minor).toBe(1)
    expect(l.tax_minor).toBe(1)
    expect(l.total_minor).toBe(2)
  })
  it('handles exclusive tax after percentage discount', () => {
    expect(line({ discount_value: '10' })).toMatchObject({
      subtotal_minor: 10000,
      discount_minor: 1000,
      tax_minor: 1350,
      total_minor: 10350,
    })
  })
  it('extracts inclusive tax after gross discount', () => {
    expect(
      line({ unit_price: '115', tax_inclusive: true, discount_value: '10' }),
    ).toMatchObject({
      subtotal_minor: 10000,
      discount_minor: 1000,
      tax_minor: 1350,
      total_minor: 10350,
    })
  })
  it('supports fixed gross discounts on inclusive prices', () => {
    expect(
      line({
        unit_price: '115',
        tax_inclusive: true,
        discount_type: 'fixed',
        discount_value: '11.50',
      }).total_minor,
    ).toBe(10350)
  })
  it('rounds inclusive tax itself half-up at an exact half-paisa', () => {
    expect(
      line({ unit_price: '0.01', tax_inclusive: true, tax_rate_bps: 10000 }),
    ).toMatchObject({ subtotal_minor: 0, tax_minor: 1, total_minor: 1 })
  })
  it('handles zero tax, zero price and full discounts', () => {
    expect(line({ tax_rate_bps: 0 }).total_minor).toBe(10000)
    expect(line({ unit_price: '0' }).total_minor).toBe(0)
    expect(line({ discount_value: '100' }).total_minor).toBe(0)
  })
  it('rejects too-large discounts, zero quantity and invalid rate', () => {
    expect(() =>
      line({ discount_type: 'fixed', discount_value: '101' }),
    ).toThrow()
    expect(() => line({ quantity: '0' })).toThrow()
    expect(() => line({ quantity: '1.0001' })).toThrow()
    expect(() => line({ tax_rate_bps: 10001 })).toThrow()
  })
  it('sums already-rounded lines, never taxes the document subtotal', () => {
    const l = line({ unit_price: '0.01', tax_rate_bps: 5000 })
    expect(sumLines([l, l]).tax_minor).toBe(2)
  })
  it('guards intermediate/final safe integer limits', () => {
    expect(() =>
      line({ unit_price: '90071992547409.91', quantity: '2' }),
    ).toThrow()
    const l = line({ unit_price: '90071992547409.91', tax_rate_bps: 0 })
    expect(() => sumLines([l, l])).toThrow()
  })
  it('keeps inclusive and exclusive identities over rounding boundaries', () => {
    for (let n = 0; n < 120; n++)
      for (const inclusive of [true, false]) {
        const l = line({
          unit_price: decimalString(n),
          tax_inclusive: inclusive,
          tax_rate_bps: 725,
          discount_value: '12.5',
        })
        expect(l.total_minor).toBe(
          l.subtotal_minor - l.discount_minor + l.tax_minor,
        )
      }
  })
  it('formats Bengali taka without losing integer precision', () => {
    expect(formatMoney(12550)).toBe('৳125.50')
    expect(formatMoney(9007199254740991)).toContain('.91')
  })
})
