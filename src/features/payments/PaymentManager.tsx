import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { listInvoices, loadInvoice } from '@/features/invoices/api'
import {
  listPayments,
  listEvents,
  recordPayment,
  recordRefund,
  deletePaymentEvent,
} from './api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Field,
  Select,
  Loading,
  ErrorMessage,
  Empty,
} from '@/components/Records'
import { formatMoney, decimalString } from '@/lib/money'
import { methods, methodLabel, sumMinor } from '@/lib/finance'
import { todayDhaka } from '@/lib/dates'
import type { PaymentBalance } from '@/types/entities'

export function PaymentManager({ invoiceId }: { invoiceId?: string }) {
  const owner = useAuth().session!.user.id
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [success, setSuccess] = useState('')
  const [editing, setEditing] = useState(false)
  const [refund, setRefund] = useState<PaymentBalance | null>(null)
  const [selected, setSelected] = useState(invoiceId || '')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayDhaka)
  const [method, setMethod] = useState('cash')
  const [customLabel, setCustomLabel] = useState('')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [filterMethod, setFilterMethod] = useState('')
  const [client, setClient] = useState('')
  const q = useQuery({
    queryKey: ['payment-ledger', owner],
    queryFn: async () => {
      const [invoices, payments, events] = await Promise.all([
        listInvoices(owner),
        listPayments(owner),
        listEvents(owner),
      ])
      return { invoices, payments, events }
    },
  })
  async function action(fn: () => Promise<unknown>, message: string) {
    setBusy(true)
    setError(undefined)
    setSuccess('')
    try {
      await fn()
      await qc.invalidateQueries()
      setSuccess(message)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  function openForm(payment?: PaymentBalance) {
    setRefund(payment || null)
    setEditing(true)
    setAmount(payment ? decimalString(payment.net_minor) : '')
    setDate(todayDhaka())
    setReference('')
    setNotes('')
    setError(undefined)
    setSuccess('')
  }
  if (q.isPending) return <Loading />
  if (q.error) return <ErrorMessage error={q.error} />
  if (!q.data) return null
  const { invoices, payments, events } = q.data
  const current = invoices.find((i) => i.id === invoiceId)
  const chosen = invoices.find((i) => i.id === selected)
  const eligible = invoices.filter(
    (i) => i.status === 'issued' && i.balance_due_minor > 0,
  )
  const clients = [
    ...new Map(
      invoices.map((i) => [
        i.client_id,
        i.client_snapshot.name || 'Unnamed client',
      ]),
    ).entries(),
  ]
  const filtered = events.filter(
    (e) =>
      (!invoiceId || e.invoice_id === invoiceId) &&
      (!from || e.event_date >= from) &&
      (!to || e.event_date <= to) &&
      (!filterMethod || e.method === filterMethod) &&
      (!client ||
        invoices.find((i) => i.id === e.invoice_id)?.client_id === client),
  )
  const currencies = [...new Set(filtered.map((e) => e.currency))]
  let totals: {
    currency: string
    received: number
    refunds: number
    net: number
  }[] = []
  let totalError: unknown
  try {
    totals = currencies.map((currency) => {
      const rows = filtered.filter((e) => e.currency === currency)
      return {
        currency,
        received: sumMinor(
          rows.filter((e) => e.kind === 'payment').map((e) => e.amount_minor),
        ),
        refunds: sumMinor(
          rows.filter((e) => e.kind === 'refund').map((e) => -e.amount_minor),
        ),
        net: sumMinor(rows.map((e) => e.amount_minor)),
      }
    })
  } catch (e) {
    totalError = e
  }
  return (
    <section aria-label="Payments" className="mb-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">
            {invoiceId ? 'Payment history' : 'Payment ledger'}
          </h2>
          {current && (
            <p className="mt-2 text-sm">
              Net paid:{' '}
              <strong>
                {formatMoney(current.paid_minor, current.currency)}
              </strong>{' '}
              · Balance due:{' '}
              <strong>
                {formatMoney(current.balance_due_minor, current.currency)}
              </strong>{' '}
              · {current.computed_status}
            </p>
          )}
        </div>
        <Button
          disabled={
            busy ||
            (invoiceId
              ? !current ||
                current.status !== 'issued' ||
                current.balance_due_minor === 0
              : eligible.length === 0)
          }
          onClick={() => openForm()}
        >
          Record payment
        </Button>
      </div>
      <ErrorMessage error={error || totalError} />
      {success && (
        <p role="status" className="text-sm text-primary">
          {success}
        </p>
      )}
      {editing && (
        <form
          className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            void action(
              async () => {
                if (refund)
                  await recordRefund(owner, refund, {
                    amount,
                    date,
                    reference,
                    notes,
                  })
                else {
                  if (!chosen) throw new Error('Choose an invoice.')
                  await recordPayment(owner, chosen, {
                    amount,
                    date,
                    method,
                    customLabel,
                    reference,
                    notes,
                  })
                }
                setEditing(false)
              },
              refund
                ? 'Refund recorded. Balance recalculated.'
                : 'Payment recorded.',
            )
          }}
        >
          <h3 className="font-semibold sm:col-span-2">
            {refund
              ? `Refund · ${invoices.find((i) => i.id === refund.invoice_id)?.invoice_number}`
              : 'Record payment'}
          </h3>
          {!refund && !invoiceId && (
            <Field label="Invoice">
              <Select
                required
                value={selected}
                disabled={busy}
                onChange={(e) => setSelected(e.target.value)}
              >
                <option value="">Choose issued invoice</option>
                {eligible.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.invoice_number} · {i.client_snapshot.name} · Due{' '}
                    {formatMoney(i.balance_due_minor, i.currency)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field
            label={`Amount (${refund?.currency || chosen?.currency || 'BDT'})`}
            hint={
              refund
                ? `Maximum refund: ${formatMoney(refund.net_minor, refund.currency)}`
                : chosen
                  ? `Balance due: ${formatMoney(chosen.balance_due_minor, chosen.currency)}`
                  : undefined
            }
          >
            <Input
              required
              inputMode="decimal"
              value={amount}
              disabled={busy}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label={refund ? 'Refund date' : 'Payment date'}>
            <Input
              required
              type="date"
              min={refund?.payment_date}
              value={date}
              disabled={busy}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          {!refund && (
            <>
              <Field label="Method">
                <Select
                  value={method}
                  disabled={busy}
                  onChange={(e) => setMethod(e.target.value)}
                >
                  {methods.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>
              {method === 'custom' && (
                <Field label="Custom method label">
                  <Input
                    required
                    maxLength={100}
                    value={customLabel}
                    disabled={busy}
                    onChange={(e) => setCustomLabel(e.target.value)}
                  />
                </Field>
              )}
            </>
          )}
          {refund && (
            <p className="text-sm">
              Refund method:{' '}
              {methodLabel(refund.method, refund.custom_method_label)} (original
              payment method)
            </p>
          )}
          <Field label="Reference (private)">
            <Input
              maxLength={500}
              value={reference}
              disabled={busy}
              onChange={(e) => setReference(e.target.value)}
            />
          </Field>
          <Field label="Notes (private)">
            <Textarea
              maxLength={5000}
              value={notes}
              disabled={busy}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
          <div className="flex gap-3 sm:col-span-2">
            <Button disabled={busy}>
              {busy ? 'Saving…' : refund ? 'Record refund' : 'Save payment'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="From date">
          <Input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="To date">
          <Input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <Field label="Filter method">
          <Select
            value={filterMethod}
            onChange={(e) => setFilterMethod(e.target.value)}
          >
            <option value="">All methods</option>
            {methods.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {!invoiceId && (
          <Field label="Client">
            <Select value={client} onChange={(e) => setClient(e.target.value)}>
              <option value="">All clients</option>
              {clients.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      {from && to && from > to && (
        <p role="alert">From date must not be after To date.</p>
      )}
      {totals.map((t) => (
        <p key={t.currency} className="rounded-xl bg-muted/50 p-4 text-sm">
          Filtered totals ({t.currency}): Received{' '}
          <strong>{formatMoney(t.received, t.currency)}</strong> · Refunds{' '}
          <strong>{formatMoney(t.refunds, t.currency)}</strong> · Net{' '}
          <strong>{formatMoney(t.net, t.currency)}</strong>
        </p>
      ))}
      {!filtered.length ? (
        <Empty text="No payments or refunds match these filters." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                {['Date / invoice', 'Method', 'Amount', 'Actions'].map((h) => (
                  <th key={h} className="p-4">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => {
                const payment = payments.find((p) => p.id === e.payment_id)
                const invoice = invoices.find((i) => i.id === e.invoice_id)
                return (
                  <tr key={`${e.kind}-${e.id}`} className="border-t">
                    <td className="p-4">
                      {e.event_date}
                      <br />
                      <Link
                        className="text-primary underline"
                        to={`/invoices/${e.invoice_id}`}
                      >
                        {invoice?.invoice_number || 'Invoice'}
                      </Link>
                      <p className="text-muted-foreground">
                        {invoice?.client_snapshot.name} ·{' '}
                        {e.kind === 'refund' ? 'Refund' : 'Payment'}
                      </p>
                      {e.kind === 'payment' && payment?.reference && (
                        <p>Reference: {payment.reference}</p>
                      )}
                      {e.kind === 'payment' && payment?.notes && (
                        <p className="whitespace-pre-wrap">{payment.notes}</p>
                      )}
                    </td>
                    <td className="p-4">
                      {methodLabel(e.method, e.custom_method_label)}
                    </td>
                    <td className="p-4 whitespace-nowrap">
                      {formatMoney(e.amount_minor, e.currency)}
                      {e.kind === 'payment' && !!payment?.refunded_minor && (
                        <p className="text-xs text-muted-foreground">
                          Refunded{' '}
                          {formatMoney(payment.refunded_minor, e.currency)}
                        </p>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap gap-2">
                        {e.kind === 'payment' && payment && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() =>
                                void action(async () => {
                                  const { invoice: latest } = await loadInvoice(
                                    owner,
                                    e.invoice_id,
                                  )
                                  const fresh = (
                                    await listPayments(owner)
                                  ).find((p) => p.id === payment.id)
                                  if (!fresh)
                                    throw new Error(
                                      'Payment no longer available.',
                                    )
                                  const { exportReceipt } =
                                    await import('./receipt')
                                  await exportReceipt(latest, fresh)
                                }, 'Receipt downloaded.')
                              }
                            >
                              Receipt PDF
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => {
                                const tab = window.open('about:blank', '_blank')
                                void action(async () => {
                                  try {
                                    const { invoice: latest } =
                                      await loadInvoice(owner, e.invoice_id)
                                    const fresh = (
                                      await listPayments(owner)
                                    ).find((p) => p.id === payment.id)
                                    if (!fresh)
                                      throw new Error(
                                        'Payment no longer available.',
                                      )
                                    const { exportReceipt } =
                                      await import('./receipt')
                                    await exportReceipt(latest, fresh, tab)
                                  } catch (error) {
                                    tab?.close()
                                    throw error
                                  }
                                }, 'Receipt opened for printing.')
                              }}
                            >
                              Print
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={
                                busy ||
                                payment.net_minor === 0 ||
                                invoice?.status !== 'issued'
                              }
                              onClick={() => openForm(payment)}
                            >
                              Refund
                            </Button>
                          </>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={
                            busy ||
                            invoice?.status !== 'issued' ||
                            (e.kind === 'payment' && !!payment?.refunded_minor)
                          }
                          title={
                            e.kind === 'payment' && payment?.refunded_minor
                              ? 'Retained for refund history'
                              : 'Soft delete an incorrect entry'
                          }
                          onClick={() => {
                            if (
                              confirm(
                                `Soft delete this ${e.kind}? This corrects the ledger; it does not refund money.`,
                              )
                            )
                              void action(
                                () => deletePaymentEvent(owner, e.id, e.kind),
                                'Entry soft deleted. Balance recalculated.',
                              )
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
