import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { publicInvoice } from './api'
import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/Records'
import { InvoiceStatusBadge } from './InvoiceStatusBadge'
import { ThemeToggle } from '@/components/ThemeToggle'
import { InvoiceHtml } from './InvoiceHtml'
export function PublicInvoicePage() {
  const { token } = useParams()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'referrer'
    meta.content = 'no-referrer'
    document.head.appendChild(meta)
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex, nofollow, noarchive'
    document.head.appendChild(robots)
    return () => { meta.remove(); robots.remove() }
  }, [])
  const q = useQuery({
    queryKey: ['public-invoice', token],
    queryFn: () => publicInvoice(token ?? ''),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 240000,
  })
  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <span className="font-display text-2xl">
          {q.data?.business.business_name || 'Invoice'}
        </span>
        <ThemeToggle />
      </header>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <ErrorMessage error={q.error} />
      ) : (
        q.data && (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h1 className="text-xl font-semibold">
                  {q.data.invoice_number}
                </h1>
                <InvoiceStatusBadge status={q.data.computed_status} />
              </div>
              <Button
                className="w-full sm:w-auto"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  setError(undefined)
                  try {
                    const fresh = await publicInvoice(token!)
                    const { downloadPdf } = await import('./pdf/export')
                    await downloadPdf(fresh)
                  } catch (e) {
                    setError(e)
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {busy ? 'Generating…' : 'Download PDF'}
              </Button>
            </div>
            {q.data.status === 'void' && (
              <p className="mb-5 rounded-lg bg-destructive/10 p-5 font-bold text-destructive">
                VOID — This invoice has been cancelled. No payment is requested.
              </p>
            )}
            <ErrorMessage error={error} />
            <InvoiceHtml invoice={q.data} />
          </>
        )
      )}
    </main>
  )
}
