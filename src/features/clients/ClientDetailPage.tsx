import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { listClients } from './api'
import { listInvoices } from '@/features/invoices/api'
import { InvoiceStatusBadge } from '@/features/invoices/InvoiceStatusBadge'
import { formatMoney } from '@/lib/money'
import { PageHeader, ErrorMessage, Loading, Empty } from '@/components/Records'
export function ClientDetailPage() {
  const owner = useAuth().session!.user.id
  const { id } = useParams()
  const q = useQuery({
    queryKey: ['client-detail', owner, id],
    queryFn: async () => ({
      client: (await listClients(owner)).find((c) => c.id === id),
      invoices: (await listInvoices(owner)).filter((i) => i.client_id === id),
    }),
  })
  if (q.isPending) return <Loading />
  if (q.error) return <ErrorMessage error={q.error} />
  if (!q.data?.client) return <Empty text="Client not found." />
  const { client: c, invoices } = q.data
  return (
    <>
      <Link to="/clients" className="text-sm text-primary">
        ← Clients
      </Link>
      <div className="mt-5">
        <PageHeader
          title={c.name}
          description={[c.email, c.phone].filter(Boolean).join(' · ')}
        />
      </div>
      <div className="mb-7 grid gap-4 rounded-xl border border-border bg-card p-6 sm:grid-cols-2">
        <p className="whitespace-pre-wrap text-sm">
          {c.address || 'No address'}
        </p>
        <p className="whitespace-pre-wrap text-sm text-muted-foreground">
          {c.notes || 'No notes'}
        </p>
      </div>
      <h2 className="mb-4 text-xl font-semibold">Invoices</h2>
      {!invoices.length ? (
        <Empty text="No invoices for this client yet." />
      ) : (
        <div className="space-y-3">
          {invoices.map((i) => (
            <Link
              to={`/invoices/${i.id}`}
              key={i.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4"
            >
              <span>
                {i.invoice_number || 'Draft'} · {i.issue_date}
                {i.archived_at ? ' · Archived' : ''}
              </span>
              <InvoiceStatusBadge status={i.computed_status} />
              <span className="text-sm">
                Due {formatMoney(i.balance_due_minor, i.currency)}
              </span>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
