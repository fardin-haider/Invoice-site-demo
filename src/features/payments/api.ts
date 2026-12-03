import { getSupabase } from '@/lib/supabase'
import { allRows } from '@/lib/query'
import {
  methodFields,
  paymentAmount,
  refundAmount,
  validDate,
} from '@/lib/finance'
import type { InvoiceBalance, PaymentBalance } from '@/types/entities'
export const listPayments = (owner: string) =>
  allRows((from, to) =>
    getSupabase()
      .from('payment_balances')
      .select('*')
      .eq('owner_id', owner)
      .order('payment_date', { ascending: false })
      .order('id')
      .range(from, to),
  )
export const listEvents = (owner: string) =>
  allRows((from, to) =>
    getSupabase()
      .from('payment_events')
      .select('*')
      .eq('owner_id', owner)
      .order('event_date', { ascending: false })
      .order('id')
      .range(from, to),
  )
export type PaymentInput = {
  amount: string
  date: string
  method: string
  customLabel: string
  reference: string
  notes: string
}
export async function recordPayment(
  owner: string,
  invoice: InvoiceBalance,
  values: PaymentInput,
) {
  const { error } = await getSupabase()
    .from('payments')
    .insert({
      owner_id: owner,
      invoice_id: invoice.id,
      currency: invoice.currency,
      amount_minor: paymentAmount(values.amount, invoice),
      payment_date: validDate(values.date),
      ...methodFields(values.method, values.customLabel),
      reference: values.reference.trim() || null,
      notes: values.notes.trim() || null,
    })
  if (error) throw error
}
export async function recordRefund(
  owner: string,
  payment: PaymentBalance,
  values: { amount: string; date: string; reference: string; notes: string },
) {
  const date = validDate(values.date)
  if (date < payment.payment_date)
    throw new Error('Refund date cannot precede payment date.')
  const { error } = await getSupabase()
    .from('payment_refunds')
    .insert({
      owner_id: owner,
      invoice_id: payment.invoice_id,
      payment_id: payment.id,
      currency: payment.currency,
      amount_minor: refundAmount(values.amount, payment.net_minor),
      refund_date: date,
      reference: values.reference.trim() || null,
      notes: values.notes.trim() || null,
    })
  if (error) throw error
}
export async function deletePaymentEvent(
  owner: string,
  id: string,
  kind: 'payment' | 'refund',
) {
  const { error, data } = await getSupabase()
    .from(kind === 'refund' ? 'payment_refunds' : 'payments')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .eq('owner_id', owner)
    .is('deleted_at', null)
    .select('id')
    .single()
  if (error) throw error
  if (!data) throw new Error('Record no longer available; refresh the page.')
}
