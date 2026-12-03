// All financial arithmetic is integer/BigInt. Rounding is half-up per line.
const MAX = BigInt(Number.MAX_SAFE_INTEGER)
export function safe(value: bigint): number {
  if (value < 0n || value > MAX)
    throw new Error('Amount is outside the supported range.')
  return Number(value)
}
export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n || denominator <= 0n)
    throw new Error('Invalid rounding operands.')
  return (numerator * 2n + denominator) / (2n * denominator)
}
export function parseDecimal(value: string, digits: number): number {
  const text = value.trim()
  if (!new RegExp(`^\\d+(?:\\.\\d{1,${digits}})?$`).test(text))
    throw new Error(
      `Use a nonnegative decimal with up to ${digits} decimal places.`,
    )
  const [whole, fraction = ''] = text.split('.')
  return safe(
    BigInt(whole) * 10n ** BigInt(digits) +
      BigInt(fraction.padEnd(digits, '0')),
  )
}
export const parseMoney = (value: string) => parseDecimal(value, 2)
export function parsePercent(value: string) {
  const bps = parseDecimal(value, 2)
  if (bps > 10000) throw new Error('Percentage must be between 0 and 100.')
  return bps
}
export function decimalString(value: number, digits = 2) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error('Expected nonnegative integer.')
  const s = String(value).padStart(digits + 1, '0')
  return digits ? `${s.slice(0, -digits)}.${s.slice(-digits)}` : s
}
export function formatMoney(minor: number, currency = 'BDT') {
  if (!Number.isSafeInteger(minor))
    throw new Error('Money must be a safe integer in minor units.')
  if (currency === 'BDT') {
    const negative = minor < 0
    const [whole, fraction] = decimalString(Math.abs(minor)).split('.')
    return `${negative ? '-' : ''}৳${BigInt(whole).toLocaleString('en-IN')}.${fraction}`
  }
  const f = new Intl.NumberFormat('en-BD', { style: 'currency', currency })
  return f.format(
    minor / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2),
  )
}
export type LineInput = {
  quantity: string
  unit_price: string
  discount_type: 'percent' | 'fixed'
  discount_value: string
  tax_rate_bps: number
  tax_inclusive: boolean
}
export type LineTotals = {
  quantity: string
  unit_price_minor: number
  discount_type: 'percent' | 'fixed'
  discount_input: number
  subtotal_minor: number
  discount_minor: number
  tax_minor: number
  total_minor: number
}
export function calculateLine(input: LineInput): LineTotals {
  const quantity = parseDecimal(input.quantity, 3)
  if (!quantity || quantity > 999999999999)
    throw new Error('Quantity must be positive with up to 3 decimal places.')
  if (
    !Number.isSafeInteger(input.tax_rate_bps) ||
    input.tax_rate_bps < 0 ||
    input.tax_rate_bps > 10000
  )
    throw new Error('Invalid tax rate.')
  const price = parseMoney(input.unit_price)
  const base = roundHalfUp(BigInt(price) * BigInt(quantity), 1000n)
  safe(base)
  const discountInput =
    input.discount_type === 'percent'
      ? parsePercent(input.discount_value)
      : parseMoney(input.discount_value)
  const discount =
    input.discount_type === 'percent'
      ? roundHalfUp(base * BigInt(discountInput), 10000n)
      : BigInt(discountInput)
  if (discount > base)
    throw new Error('Discount cannot exceed the line amount.')
  const after = base - discount
  const rate = BigInt(input.tax_rate_bps)
  const tax = input.tax_inclusive
    ? roundHalfUp(after * rate, 10000n + rate)
    : roundHalfUp(after * rate, 10000n)
  const netBase = input.tax_inclusive
    ? base - roundHalfUp(base * rate, 10000n + rate)
    : base
  const netAfter = input.tax_inclusive ? after - tax : after
  return {
    quantity: decimalString(quantity, 3),
    unit_price_minor: price,
    discount_type: input.discount_type,
    discount_input: discountInput,
    subtotal_minor: safe(netBase),
    discount_minor: safe(netBase - netAfter),
    tax_minor: safe(tax),
    total_minor: safe(netAfter + tax),
  }
}
export function sumLines(lines: LineTotals[]) {
  const sum = (
    key: 'subtotal_minor' | 'discount_minor' | 'tax_minor' | 'total_minor',
  ) => safe(lines.reduce((total, line) => total + BigInt(line[key]), 0n))
  return {
    subtotal_minor: sum('subtotal_minor'),
    discount_minor: sum('discount_minor'),
    tax_minor: sum('tax_minor'),
    total_minor: sum('total_minor'),
  }
}
