import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { listClients } from '@/features/clients/api'
import {
  listInvoices,
  invoiceDisplay,
  updateInvoice,
} from '@/features/invoices/api'
import { InvoiceStatusBadge } from '@/features/invoices/InvoiceStatusBadge'
import { formatMoney } from '@/lib/money'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  PageHeader,
  Search,
  Select,
  Field,
  ErrorMessage,
  Loading,
  Empty,
} from '@/components/Records'
const MAX = 20
export function InvoicesPage() {
  const owner = useAuth().session!.user.id
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [client, setClient] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [archive, setArchive] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState<unknown>()
  const q = useQuery({
    queryKey: ['invoices', owner],
    queryFn: () => listInvoices(owner),
  })
  const clients = useQuery({
    queryKey: ['clients', owner],
    queryFn: () => listClients(owner),
  })
  const name = (id: string) =>
    clients.data?.find((c) => c.id === id)?.name ?? ''
  const rows =
    q.data?.filter(
      (i) =>
        !!i.archived_at === archive &&
        (!status || i.computed_status === status) &&
        (!client || i.client_id === client) &&
        (!from || i.issue_date >= from) &&
        (!to || i.issue_date <= to) &&
        `${i.invoice_number ?? 'draft'} ${i.client_snapshot.name ?? name(i.client_id)}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) ?? []
  async function bulk(zip: boolean) {
    setBusy(true)
    setError(undefined)
    setProgress('Preparing…')
    try {
      if (zip) {
        const { downloadZip } = await import('@/features/invoices/pdf/export')
        await downloadZip(
          selected,
          (id) => invoiceDisplay(owner, id),
          (n) => setProgress(`Generated ${n} / ${selected.length}`),
        )
      } else {
        for (const id of selected)
          await updateInvoice(owner, id, {
            archived_at: archive ? null : new Date().toISOString(),
          })
        await qc.invalidateQueries({ queryKey: ['invoices', owner] })
        setSelected([])
      }
      setProgress(zip ? 'ZIP downloaded.' : 'Archive updated.')
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <PageHeader
        title="Invoices"
        description="From first draft to the final detail."
      >
        <Button asChild>
          <Link to="/invoices/new">New invoice</Link>
        </Button>
      </PageHeader>
      <ErrorMessage error={q.error || clients.error || error} />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Search
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search number or client"
        />
        <Select
          aria-label="Invoice status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          {['draft', 'unpaid', 'partial', 'paid', 'overdue', 'void'].map(
            (s) => (
              <option key={s}>{s}</option>
            ),
          )}
        </Select>
        <Select
          aria-label="Invoice client"
          value={client}
          onChange={(e) => setClient(e.target.value)}
        >
          <option value="">All clients</option>
          {clients.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Field label="Issue date from">
          <Input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="Issue date to">
          <Input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={archive}
            onChange={(e) => {
              setArchive(e.target.checked)
              setSelected([])
            }}
          />
          Show archived invoices
        </label>
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="text-xs text-muted-foreground">
          {selected.length} selected · max {MAX} per ZIP
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={!selected.length || busy}
          onClick={() => bulk(true)}
        >
          Download ZIP
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!selected.length || busy}
          onClick={() => bulk(false)}
        >
          {archive ? 'Unarchive' : 'Archive'} selected
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!selected.length || busy}
          onClick={() => setSelected([])}
        >
          Clear selection
        </Button>
        <span role="status" className="text-xs text-muted-foreground">
          {progress}
        </span>
      </div>
      {q.isPending ? (
        <Loading />
      ) : !rows.length ? (
        <Empty />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="p-4">Select</th>
                <th className="p-4">Invoice / Client</th>
                <th className="p-4">Issued / Due</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Total / Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} className="border-b border-border last:border-0">
                  <td className="p-4">
                    <input
                      type="checkbox"
                      aria-label={`Select ${i.invoice_number || 'draft'} for ${name(i.client_id)}`}
                      checked={selected.includes(i.id)}
                      disabled={
                        busy ||
                        (!selected.includes(i.id) && selected.length >= MAX)
                      }
                      onChange={(e) =>
                        setSelected((v) =>
                          e.target.checked
                            ? [...v, i.id]
                            : v.filter((id) => id !== i.id),
                        )
                      }
                    />
                  </td>
                  <td className="p-4">
                    <Link
                      className="font-semibold text-primary hover:underline"
                      to={`/invoices/${i.id}`}
                    >
                      {i.invoice_number || 'Draft'}
                    </Link>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {i.client_snapshot.name || name(i.client_id)}
                    </p>
                  </td>
                  <td className="whitespace-nowrap p-4 text-xs">
                    {i.issue_date}
                    <p className="mt-1 text-muted-foreground">
                      Due {i.due_date || '—'}
                    </p>
                  </td>
                  <td className="p-4">
                    <InvoiceStatusBadge status={i.computed_status} />
                  </td>
                  <td className="whitespace-nowrap p-4 text-right">
                    {formatMoney(i.total_minor, i.currency)}
                    <p className="mt-1 text-xs text-muted-foreground">
                      Due {formatMoney(i.balance_due_minor, i.currency)}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
