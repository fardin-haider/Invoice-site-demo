import { useEffect, useState } from 'react'
import type { InvoiceDisplay } from '@/types/entities'
import { makePdf } from './export'
import { ErrorMessage } from '@/components/Records'
export default function InvoicePreview({
  invoice,
}: {
  invoice: InvoiceDisplay
}) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let active = true
    let created = ''
    setBusy(true)
    setError(undefined)
    const timer = setTimeout(() => {
      void makePdf(invoice)
        .then((blob) => {
          if (active) {
            created = URL.createObjectURL(blob)
            setUrl(created)
            setBusy(false)
          }
        })
        .catch((e) => {
          if (active) {
            setError(e)
            setBusy(false)
          }
        })
    }, 450)
    return () => {
      active = false
      clearTimeout(timer)
      if (created) URL.revokeObjectURL(created)
    }
  }, [invoice])
  return (
    <div>
      <ErrorMessage error={error} />
      {busy && (
        <p role="status" className="mb-2 text-xs text-muted-foreground">
          Updating PDF preview…
        </p>
      )}
      {url && (
        <iframe
          title="Live invoice PDF preview"
          src={url}
          className="h-[680px] w-full rounded-lg border border-border bg-white"
        />
      )}
      {url && (
        <a
          className="mt-2 block text-xs text-primary underline"
          href={url}
          target="_blank"
          rel="noreferrer"
        >
          Open preview in a new tab
        </a>
      )}
    </div>
  )
}
