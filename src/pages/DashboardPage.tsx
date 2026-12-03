import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { loadDashboard } from '@/features/dashboard/api'
import { MonthlyChart } from '@/features/dashboard/MonthlyChart'
import {
  PageHeader,
  Field,
  Select,
  Loading,
  ErrorMessage,
  Empty,
} from '@/components/Records'
import { formatMoney } from '@/lib/money'
import { methodLabel } from '@/lib/finance'
import { InvoiceStatusBadge } from '@/features/invoices/InvoiceStatusBadge'
export function DashboardPage() {
  const owner = useAuth().session!.user.id
  const [currency, setCurrency] = useState('BDT')
  const q = useQuery({
    queryKey: ['dashboard', owner, currency],
    queryFn: () => loadDashboard(owner, currency),
    refetchInterval: 60000,
  })
  if (q.isPending) return <Loading />
  if (q.error) return <ErrorMessage error={q.error} />
  const { report: r, invoices, events, currencies } = q.data
  const month = r.months[r.months.length - 1]
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Your business in numbers · ${r.asOf} · Asia/Dhaka`}
      >
        <Field label="Currency">
          <Select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
      </PageHeader>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          ['Total sales (including tax)', r.sales, 'Issued invoices, all time'],
          ['Net collected', r.collected, 'Payments minus refunds, all time'],
          ['Outstanding', r.outstanding, 'Issued invoice balances'],
          ['Overdue', r.overdue, 'Unpaid balance past due date'],
          [
            'Paid this month (net)',
            r.paidThisMonth,
            'Payments minus refunds this month',
          ],
        ].map(([label, value, hint]) => (
          <div key={String(label)} className="rounded-xl border bg-card p-5">
            <h2 className="text-sm text-muted-foreground">{label}</h2>
            <p className="my-3 text-2xl font-semibold">
              {formatMoney(Number(value), currency)}
            </p>
            <p className="text-xs text-muted-foreground">{hint}</p>
          </div>
        ))}
      </div>
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border bg-primary/5 p-6">
          <h2 className="font-semibold">This month · Profit before tax</h2>
          <p className="my-3 text-3xl font-semibold">
            {formatMoney(month.profit, currency)}
          </p>
          <p className="text-sm">
            Sales before tax {formatMoney(month.sales, currency)} − expenses{' '}
            {formatMoney(month.expenses, currency)}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Sales = invoice subtotal minus discount, grouped by issue date.
          </p>
        </div>
        <div className="rounded-xl border bg-card p-6">
          <h2 className="font-semibold">This month · Cash after expenses</h2>
          <p className="my-3 text-3xl font-semibold">
            {formatMoney(month.cash, currency)}
          </p>
          <p className="text-sm">
            Net collected {formatMoney(month.collected, currency)} − expenses{' '}
            {formatMoney(month.expenses, currency)}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Payments and refunds grouped by their transaction dates.
          </p>
        </div>
      </div>
      <MonthlyChart months={r.months} currency={currency} />
      <p className="my-4 text-xs text-muted-foreground">
        Draft, void and deleted invoices are excluded. Archived issued invoices
        remain included. Expenses are grouped by expense date. Currencies are
        shown separately.
      </p>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-4 text-lg font-semibold">Recent invoices</h2>
          {!invoices.length ? (
            <Empty text="No issued invoices yet." />
          ) : (
            invoices.map((i) => (
              <Link
                key={i.id}
                to={`/invoices/${i.id}`}
                className="flex flex-wrap items-center justify-between gap-2 border-t py-4"
              >
                <div className="text-sm">
                  <strong>{i.invoice_number}</strong>
                  <p className="text-muted-foreground">
                    {i.client_snapshot.name} · {i.issue_date}
                  </p>
                </div>
                <span>{formatMoney(i.total_minor, currency)}</span>
                <InvoiceStatusBadge status={i.computed_status} />
              </Link>
            ))
          )}
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="mb-4 text-lg font-semibold">
            Recent payments and refunds
          </h2>
          {!events.length ? (
            <Empty text="No payments yet." />
          ) : (
            events.map((e) => (
              <Link
                key={`${e.kind}-${e.id}`}
                to={`/invoices/${e.invoice_id}`}
                className="flex items-center justify-between gap-2 border-t py-4"
              >
                <div className="text-sm">
                  <strong>
                    {e.invoice_number} ·{' '}
                    {e.kind === 'refund' ? 'Refund' : 'Payment'}
                  </strong>
                  <p className="text-muted-foreground">
                    {e.event_date} ·{' '}
                    {methodLabel(e.method, e.custom_method_label)}
                  </p>
                </div>
                <span>{formatMoney(e.amount_minor, currency)}</span>
              </Link>
            ))
          )}
        </section>
      </div>
    </>
  )
}
