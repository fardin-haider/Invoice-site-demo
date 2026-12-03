import { lazy, Suspense, useState } from 'react'
import { PaymentManager } from '@/features/payments/PaymentManager'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { loadInvoice, invoiceDisplay, voidInvoice, updateInvoice } from './api'
import { InvoiceStatusBadge } from './InvoiceStatusBadge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { PageHeader, Loading, ErrorMessage, Field } from '@/components/Records'
const Preview = lazy(() => import('./pdf/InvoicePreview'))
export function InvoiceDetailPage() {
  const owner = useAuth().session!.user.id
  const { id } = useParams()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [notes, setNotes] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const q = useQuery({
    queryKey: ['invoice', owner, id],
    queryFn: async () => ({
      ...(await loadInvoice(owner, id!)),
      display: await invoiceDisplay(owner, id!),
    }),
    refetchOnWindowFocus: false,
  })
  async function action(fn: () => Promise<unknown>) {
    setError(undefined)
    setBusy(true)
    try {
      await fn()
      await qc.invalidateQueries({ queryKey: ['invoices', owner] })
      await qc.invalidateQueries({ queryKey: ['invoice', owner, id] })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  if (q.isPending) return <Loading />
  if (q.error) return <ErrorMessage error={q.error} />
  if (!q.data) return null
  const { invoice: i, display } = q.data
  return (
    <>
      <PageHeader
        title={i.invoice_number || 'Draft invoice'}
        description={`${display.client.name} · ${i.issue_date}`}
      >
        <InvoiceStatusBadge status={i.computed_status} />
      </PageHeader>
      <ErrorMessage error={error} />
      {i.status === 'void' && (
        <p
          role="status"
          className="mb-5 rounded-lg border border-destructive/40 bg-destructive/10 p-5 font-bold text-destructive"
        >
          VOID — This invoice has been cancelled. No payment is requested.
        </p>
      )}
      <div className="mb-6 flex flex-wrap gap-3">
        {i.status === 'draft' && (
          <Button asChild>
            <Link to={`/invoices/${id}/edit`}>Edit draft / Issue</Link>
          </Button>
        )}
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            action(async () => {
              const { downloadPdf } = await import('./pdf/export')
              await downloadPdf(await invoiceDisplay(owner, id!))
            })
          }
        >
          Download PDF
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            const tab = window.open('about:blank', '_blank')
            void action(async () => {
              try {
                const { printPdf } = await import('./pdf/export')
                await printPdf(await invoiceDisplay(owner, id!), tab)
              } catch (error) {
                tab?.close()
                throw error
              }
            })
          }}
        >
          Print
        </Button>
        <Button asChild variant="outline">
          <Link to={`/invoices/new?clone=${id}`}>Clone</Link>
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() =>
            action(() =>
              updateInvoice(owner, id!, {
                archived_at: i.archived_at ? null : new Date().toISOString(),
              }),
            )
          }
        >
          {i.archived_at ? 'Unarchive' : 'Archive'}
        </Button>
        {i.status === 'issued' && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (i.paid_minor > 0) {
                setError(
                  new Error(
                    'Net paid must be zero before voiding. Refund active payments first.',
                  ),
                )
                return
              }
              if (confirm('Void this invoice? This cannot be undone.'))
                void action(() => voidInvoice(id!))
            }}
          >
            Void
          </Button>
        )}
        {i.status !== 'draft' && (
          <Button
            variant="outline"
            onClick={() =>
              action(async () => {
                await navigator.clipboard.writeText(
                  `${location.origin}/public/invoices/${i.public_token}`,
                )
                setCopied(true)
              })
            }
          >
            {copied ? 'Link copied' : 'Copy public link'}
          </Button>
        )}
      </div>
      {i.status !== 'draft' && (
        <div className="mb-6 rounded-xl border border-border bg-card p-5">
          <Field label="Notes (the only editable invoice content)">
            <Textarea
              value={notes ?? i.notes ?? ''}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={5000}
            />
          </Field>
          <Button
            className="mt-3"
            disabled={busy || notes === null}
            onClick={() =>
              action(async () => {
                await updateInvoice(owner, id!, { notes: notes ?? '' })
                setNotes(null)
              })
            }
          >
            Save notes
          </Button>
        </div>
      )}
      <PaymentManager invoiceId={id} />
      <Suspense fallback={<Loading />}>
        <Preview invoice={display} />
      </Suspense>
      <p className="mt-4 text-xs text-muted-foreground">
        {i.viewed_at
          ? `First viewed: ${new Date(i.viewed_at).toLocaleString('en-BD', { timeZone: 'Asia/Dhaka' })} (Bangladesh time)`
          : 'No public views recorded.'}
      </p>
    </>
  )
}
