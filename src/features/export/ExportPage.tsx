import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageHeader, Field, Select, ErrorMessage } from '@/components/Records'
import { downloadBlob } from '@/lib/download'
import { todayDhaka } from '@/lib/dates'
import { csvText, xlsxBlob } from './format'
import { loadExport } from './api'

export function ExportPage() {
  const owner = useAuth().session!.user.id
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [dataset, setDataset] = useState('Invoices')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [notice, setNotice] = useState('')
  async function download(format: 'csv' | 'xlsx', everything = false) {
    setError(undefined); setNotice(''); setBusy(true)
    try {
      if (from && to && from > to) throw new Error('From date must be on or before To date.')
      const all = await loadExport(owner, from, to)
      const selected = everything ? all : all.filter(d => d.name === dataset)
      const blob = format === 'csv' ? new Blob([csvText(selected[0])], { type: 'text/csv;charset=utf-8' }) : await xlsxBlob(selected)
      downloadBlob(blob, `invoice-site-${everything ? 'everything' : dataset.toLowerCase()}-${todayDhaka()}.${format}`)
      setNotice(`Downloaded ${selected.reduce((sum, d) => sum + d.rows.length, 0)} rows across ${selected.length} dataset(s).`)
    } catch (e) { setError(e) } finally { setBusy(false) }
  }
  return <>
    <PageHeader title="Export" description="Download your records for Excel or your accountant." />
    <div className="rounded-xl border bg-card p-5 sm:p-7">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Dataset"><Select value={dataset} disabled={busy} onChange={e => setDataset(e.target.value)}>{['Invoices', 'Payments', 'Refunds', 'Clients', 'Products', 'Expenses'].map(name => <option key={name}>{name}</option>)}</Select></Field>
        <Field label="From date (inclusive)"><Input type="date" value={from} disabled={busy} onChange={e => setFrom(e.target.value)} /></Field>
        <Field label="To date (inclusive)"><Input type="date" value={to} disabled={busy} onChange={e => setTo(e.target.value)} /></Field>
      </div>
      <p className="my-4 text-sm leading-6 text-muted-foreground">Dates use Asia/Dhaka. Filters use invoice issue dates, payment/refund transaction dates, expense dates, and creation dates for clients/products. Leave both dates blank for all records. Deleted rows are excluded; archived records are included.</p>
      <p className="mb-5 text-sm text-muted-foreground">Invoice status, net paid and balance are current at export time, including payments outside the selected date range. Refund amounts are positive on the Refunds sheet; subtract them from Payments. Files contain DD/MM/YYYY dates and separate currencies.</p>
      <div className="flex flex-wrap gap-3"><Button disabled={busy} onClick={() => download('csv')}>Download CSV</Button><Button disabled={busy} variant="outline" onClick={() => download('xlsx')}>Download XLSX</Button><Button disabled={busy} variant="outline" onClick={() => download('xlsx', true)}>Download everything · XLSX</Button></div>
      {busy && <p role="status" className="mt-4 text-sm">Preparing your download…</p>}
      {notice && <p role="status" className="mt-4 text-sm">{notice}</p>}
      <ErrorMessage error={error} />
    </div>
  </>
}
