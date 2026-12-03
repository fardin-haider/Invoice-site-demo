import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { PageHeader, Field, Select, ErrorMessage } from '@/components/Records'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { checkFile } from './limits'
import { methodLabel } from '@/lib/finance'
import type { ImportSheet } from './parse'
import { importFields, suggestMapping, validateImport, type ImportKind, type Mapping, type PreviewRow } from './validation'
import { commitImport, importContext, importHistory, undoImport } from './api'

export function ImportPage() {
  const owner = useAuth().session!.user.id
  const qc = useQueryClient()
  const [kind, setKind] = useState<ImportKind>('clients')
  const [filename, setFilename] = useState('')
  const [sheets, setSheets] = useState<ImportSheet[]>([])
  const [sheetIndex, setSheetIndex] = useState(0)
  const [mapping, setMapping] = useState<Mapping>({})
  const [preview, setPreview] = useState<PreviewRow[]>([])
  const [page, setPage] = useState(0)
  const [batchId, setBatchId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [notice, setNotice] = useState('')
  const [undo, setUndo] = useState<string | null>(null)
  const worker = useRef<Worker | null>(null)
  useEffect(() => () => worker.current?.terminate(), [])
  const history = useQuery({ queryKey: ['import-history', owner], queryFn: () => importHistory(owner) })
  const sheet = sheets[sheetIndex]
  const invalid = preview.filter(row => row.errors.length > 0).length
  function resetPreview() { setPreview([]); setBatchId(''); setPage(0); setError(undefined); setNotice('') }
  async function upload(file: File) {
    resetPreview(); setSheets([]); setBusy(true); setFilename(file.name)
    try {
      checkFile(file.name, file.size)
      const buffer = await file.arrayBuffer()
      const parsed = await new Promise<ImportSheet[]>((resolve, reject) => {
        const parser = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' })
        worker.current = parser
        const timer = setTimeout(() => { parser.terminate(); reject(new Error('Parsing took too long. Use a smaller file.')) }, 30000)
        const finish = () => { clearTimeout(timer); parser.terminate(); worker.current = null }
        parser.onmessage = (event: MessageEvent<{ sheets?: ImportSheet[]; error?: string }>) => { finish(); event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.sheets || []) }
        parser.onerror = () => { finish(); reject(new Error('Could not parse file. Save a fresh CSV/XLSX and try again.')) }
        parser.postMessage({ name: file.name, buffer }, [buffer])
      })
      if (!parsed.length) throw new Error('No sheet contains a header and data rows.')
      setSheets(parsed); setSheetIndex(0); setMapping(suggestMapping(kind, parsed[0].headers))
    } catch (e) { setError(e) } finally { setBusy(false) }
  }
  async function previewRows() {
    setBusy(true); setError(undefined); setNotice('')
    try { setPreview(validateImport(kind, sheet, mapping, await importContext(owner))); setPage(0); setBatchId(crypto.randomUUID()) }
    catch (e) { setPreview([]); setError(e) } finally { setBusy(false) }
  }
  async function save() {
    if (invalid || !preview.length || !batchId) return
    setBusy(true); setError(undefined)
    try {
      const result = await commitImport(kind, preview.map(row => row.values), batchId, filename)
      setPreview([]); setSheets([]); setBatchId('')
      setNotice(`Imported ${result.count} ${kind}. Batch ${result.batch_id}.`)
      await qc.invalidateQueries()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }
  async function confirmUndo() {
    if (!undo) return
    setBusy(true); setError(undefined)
    try { const count = await undoImport(undo); setUndo(null); setNotice(`Undid import: ${count} rows soft-deleted.`); await qc.invalidateQueries() }
    catch (e) { setError(e) } finally { setBusy(false) }
  }
  return <>
    <PageHeader title="Import" description="Review every row before adding clients, products or expenses." />
    <section className="space-y-5 rounded-xl border bg-card p-5 sm:p-7">
      <p className="text-sm leading-6 text-muted-foreground">CSV or XLSX, up to 5 MiB and 2,000 data rows across the file. Use DD/MM/YYYY dates, decimal amounts without currency symbols or grouping commas, and text cells for phone numbers/SKUs to retain leading zeros. Formula cells must be pasted as values first.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Import type"><Select disabled={busy} value={kind} onChange={e => { const next = e.target.value as ImportKind; setKind(next); resetPreview(); if (sheet) setMapping(suggestMapping(next, sheet.headers)) }}>{(['clients', 'products', 'expenses'] as const).map(type => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}</Select></Field>
        <Field label="Upload CSV or XLSX"><Input type="file" accept=".csv,.xlsx" disabled={busy} onChange={e => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = '' }} /></Field>
      </div>
      {sheet && <>
        <p className="break-words text-sm font-medium">File: {filename}</p>
        <Field label="Worksheet"><Select value={sheetIndex} disabled={busy} onChange={e => { const next = Number(e.target.value); setSheetIndex(next); resetPreview(); setMapping(suggestMapping(kind, sheets[next].headers)) }}>{sheets.map((s, i) => <option value={i} key={i}>{s.name} · {s.rows.length} rows</option>)}</Select></Field>
        <h2 className="font-semibold">Map columns</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{importFields[kind].map(field => <Field key={field.key} label={`${field.label}${field.required ? ' *' : ''}`}><Select disabled={busy} value={mapping[field.key] || ''} onChange={e => { resetPreview(); setMapping({ ...mapping, [field.key]: e.target.value }) }}><option value="">Not mapped</option>{sheet.headers.map((h, i) => <option key={i} value={String(i)}>{i + 1}. {h}</option>)}</Select></Field>)}</div>
        {kind === 'products' && <p className="text-sm">Tax names must match one existing tax rate in Settings. Blank means no tax. Unknown or ambiguous names block import.</p>}
        {kind === 'expenses' && <p className="text-sm">Cash, Bank, bKash and Nagad map to their standard methods. Any other method text becomes its custom label. Categories are free text.</p>}
        <Button disabled={busy} onClick={previewRows}>Validate and preview</Button>
      </>}
      {preview.length > 0 && <>
        <h2 className="font-semibold">Preview · {preview.length} rows · {invalid} with errors</h2>
        <p className="text-sm">Parsed dates below use YYYY-MM-DD. Check them before confirming. Duplicate rows must be corrected in your file; nothing is skipped or overwritten.</p>
        <div className="max-h-[32rem] overflow-auto rounded border"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-muted"><tr><th className="p-3">Row</th><th className="p-3">Parsed values</th><th className="p-3">Validation</th></tr></thead><tbody>{preview.slice(page * 50, (page + 1) * 50).map(row => <tr key={row.row} className="border-t align-top"><td className="p-3">{row.row}</td><td className="min-w-64 p-3"><dl>{Object.entries(row.values).filter(([key, v]) => v && key !== 'custom_method_label').map(([key, value]) => <div key={key} className="mb-1 break-words"><dt className="inline font-semibold">{key === 'expense_date' ? 'Parsed date (YYYY-MM-DD)' : importFields[kind].find(field => field.key === key)?.label || key}: </dt><dd className="inline whitespace-pre-wrap">{key === 'method' ? methodLabel(value, row.values.custom_method_label) : value}</dd></div>)}</dl></td><td className="min-w-48 p-3">{row.errors.length ? <ul className="space-y-2 text-destructive">{row.errors.map((error, i) => <li key={i}>{error}</li>)}</ul> : 'Ready'}</td></tr>)}</tbody></table></div>
        <div className="flex flex-wrap items-center gap-3"><Button variant="outline" disabled={page === 0 || busy} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-sm">Page {page + 1} of {Math.ceil(preview.length / 50)}</span><Button variant="outline" disabled={(page + 1) * 50 >= preview.length || busy} onClick={() => setPage(page + 1)}>Next</Button></div>
        <Button disabled={busy || invalid > 0} onClick={save}>Confirm import of all {preview.length} rows</Button>
        <p className="text-xs text-muted-foreground">One transaction: every row succeeds or none is saved. A failed request can be retried safely with the same preview.</p>
      </>}
      {busy && <p role="status">Working…</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      <ErrorMessage error={error} />
    </section>
    <section className="mt-8 space-y-4"><h2 className="text-xl font-semibold">Import history</h2><p className="text-sm text-muted-foreground">Undo only soft-deletes records from that batch. It is blocked if active imported records were edited or used by invoices. Past sales remain in Excel.</p>
      <ErrorMessage error={history.error} />
      {history.data?.map(batch => <div key={batch.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4"><div className="min-w-0 text-sm"><p className="break-words font-semibold">{String(batch.metadata.filename || batch.entity_type)} · {String(batch.metadata.count)} {batch.entity_type}</p><p>{new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(batch.created_at))} · Dhaka</p><p className="break-all text-xs text-muted-foreground">Batch {batch.id}</p></div>{batch.metadata.undone_at ? <span className="text-sm">Undone</span> : <Button variant="outline" disabled={busy} onClick={() => setUndo(batch.id)}>Undo this import</Button>}</div>)}
      {undo && <div className="rounded-xl border bg-card p-5"><p className="mb-3 break-words text-sm">Soft-delete the imported records in batch {undo}? Existing records from other batches will be kept.</p><div className="flex gap-3"><Button disabled={busy} onClick={confirmUndo}>Confirm undo</Button><Button variant="outline" disabled={busy} onClick={() => setUndo(null)}>Cancel</Button></div></div>}
    </section>
  </>
}
