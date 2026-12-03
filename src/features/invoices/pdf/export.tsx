import { pdf } from '@react-pdf/renderer'
import JSZip from 'jszip'
import { InvoiceDocument, registerInvoiceFonts } from './InvoiceDocument'
import type { InvoiceDisplay } from '@/types/entities'
export const MAX_BULK_INVOICES = 20
let registered = false
let pdfQueue: Promise<unknown> = Promise.resolve()
async function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read logo.'))
    reader.readAsDataURL(blob)
  })
}
export async function prepareLogo(url: string) {
  const r = await fetch(url, { referrerPolicy: 'no-referrer' })
  if (!r.ok) throw new Error('Could not load logo. Refresh and try again.')
  const blob = await r.blob()
  if (blob.size > 2 * 1024 * 1024) throw new Error('Logo exceeds 2 MB.')
  if (blob.type === 'image/webp') {
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    bitmap.close()
    return canvas.toDataURL('image/png')
  }
  return dataUrl(blob)
}
export function makePdf(invoice: InvoiceDisplay): Promise<Blob> {
  const task = pdfQueue
    .catch(() => {})
    .then(async () => {
      if (!registered) {
        registerInvoiceFonts()
        registered = true
      }
      const logo_url = invoice.logo_url
        ? await prepareLogo(invoice.logo_url)
        : null
      return pdf(
        <InvoiceDocument invoice={{ ...invoice, logo_url }} />,
      ).toBlob()
    })
  pdfQueue = task
  return task
}
export function filename(invoice: InvoiceDisplay) {
  return `${(invoice.invoice_number || 'draft').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`
}
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export async function downloadPdf(invoice: InvoiceDisplay) {
  saveBlob(await makePdf(invoice), filename(invoice))
}
export async function printPdf(
  invoice: InvoiceDisplay,
  openedTab?: Window | null,
) {
  const tab =
    openedTab === undefined ? window.open('about:blank', '_blank') : openedTab
  if (!tab) throw new Error('Allow pop-ups to print this invoice.')
  tab.opener = null
  try {
    const url = URL.createObjectURL(await makePdf(invoice))
    tab.location.href = url
    tab.onload = () => {
      try {
        tab.print()
      } catch {
        /* Native PDF viewer includes its own Print button. */
      }
    }
    setTimeout(() => URL.revokeObjectURL(url), 120000)
  } catch (error) {
    tab.close()
    throw error
  }
}
export async function downloadZip(
  ids: string[],
  load: (id: string) => Promise<InvoiceDisplay>,
  progress: (n: number) => void,
) {
  const unique = [...new Set(ids)]
  if (!unique.length || unique.length > MAX_BULK_INVOICES)
    throw new Error(`Choose 1–${MAX_BULK_INVOICES} invoices per ZIP.`)
  const zip = new JSZip()
  for (let n = 0; n < unique.length; n++) {
    const doc = await load(unique[n])
    zip.file(
      `${String(n + 1).padStart(2, '0')}-${filename(doc)}`,
      await makePdf(doc),
    )
    progress(n + 1)
  }
  saveBlob(await zip.generateAsync({ type: 'blob' }), 'invoices.zip')
}
