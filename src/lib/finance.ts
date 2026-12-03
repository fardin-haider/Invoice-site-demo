import { parseMoney } from './money'
import type { InvoiceBalance } from '@/types/entities'

export function signedMinor(value: bigint): number {
  if (
    value > BigInt(Number.MAX_SAFE_INTEGER) ||
    value < BigInt(Number.MIN_SAFE_INTEGER)
  )
    throw new Error('Total is outside the supported integer range.')
  return Number(value)
}
export function minor(value: number): bigint {
  if (!Number.isSafeInteger(value))
    throw new Error('Expected integer minor units.')
  return BigInt(value)
}
export const sumMinor = (values: number[]) =>
  signedMinor(values.reduce((sum, value) => sum + minor(value), 0n))
export function settlement(
  total: number,
  payments: number[],
  refunds: number[],
  status: InvoiceBalance['status'],
  due: string | null,
  today: string,
) {
  const net =
    payments.reduce((sum, n) => sum + minor(n), 0n) -
    refunds.reduce((sum, n) => sum + minor(n), 0n)
  if (net < 0n || net > minor(total))
    throw new Error('Invalid payment balance.')
  const balance = signedMinor(minor(total) - net)
  return {
    paid_minor: signedMinor(net),
    balance_due_minor: balance,
    computed_status:
      status !== 'issued'
        ? status
        : balance === 0
          ? 'paid'
          : due && due < today
            ? 'overdue'
            : net > 0n
              ? 'partial'
              : 'unpaid',
    is_partial: net > 0n && balance > 0,
  }
}
export function paymentAmount(
  text: string,
  invoice: Pick<InvoiceBalance, 'status' | 'balance_due_minor'>,
) {
  if (invoice.status !== 'issued')
    throw new Error('Payments require an issued invoice.')
  const amount = positiveAmount(text)
  if (amount > invoice.balance_due_minor)
    throw new Error('Payment exceeds the invoice balance.')
  return amount
}
export function positiveAmount(text: string) {
  const amount = parseMoney(text)
  if (amount === 0) throw new Error('Amount must be greater than zero.')
  return amount
}
export function refundAmount(text: string, remaining: number) {
  const amount = positiveAmount(text)
  if (amount > remaining)
    throw new Error('Refund exceeds the unrefunded payment amount.')
  return amount
}
export function validDate(value: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw new Error('Enter a valid date.')
  return value
}
export const methods = [
  ['cash', 'Cash'],
  ['bank', 'Bank'],
  ['bkash', 'bKash'],
  ['nagad', 'Nagad'],
  ['custom', 'Custom'],
] as const
export function methodLabel(method: string, custom?: string | null) {
  return method === 'custom'
    ? custom || 'Custom'
    : methods.find(([key]) => key === method)?.[1] || method
}
export function methodFields(method: string, label: string) {
  if (!methods.some(([key]) => key === method))
    throw new Error('Choose a payment method.')
  if (method === 'custom' && (!label.trim() || label.trim().length > 100))
    throw new Error('Enter a custom method label (up to 100 characters).')
  return {
    method,
    custom_method_label: method === 'custom' ? label.trim() : null,
  }
}
