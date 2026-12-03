import { logoUrl } from '@/features/settings/api'
import { Document, Page, Text, View, pdf } from '@react-pdf/renderer'
import { registerInvoiceFonts, PdfBrandHeader, pdfStyles, invoiceColors } from '@/features/invoices/pdf/InvoiceDocument'
import { saveBlob, prepareLogo } from '@/features/invoices/pdf/export'
import { formatMoney } from '@/lib/money'
import { methodLabel } from '@/lib/finance'
import type { InvoiceBalance, PaymentBalance } from '@/types/entities'
// Only persisted snapshots enter the receipt; this module never reads Settings.
export function receiptData(invoice: InvoiceBalance, payment: PaymentBalance) {
  if (
    payment.invoice_id !== invoice.id ||
    payment.currency !== invoice.currency ||
    invoice.status === 'draft'
  )
    throw new Error('Receipt invoice does not match payment.')
  return {
    business: invoice.business_snapshot,
    client: invoice.client_snapshot,
    invoice_number: invoice.invoice_number,
    amount: formatMoney(payment.amount_minor, payment.currency),
    method: methodLabel(payment.method, payment.custom_method_label),
    date: payment.payment_date,
    refunded: formatMoney(payment.refunded_minor, payment.currency),
    remaining: formatMoney(invoice.balance_due_minor, invoice.currency),
  }
}
export function ReceiptDocument({
  invoice,
  payment,
  logo = null,
}: {
  invoice: InvoiceBalance
  payment: PaymentBalance
  logo?: string | null
}) {
  const r = receiptData(invoice, payment)
  const { primary, accent } = invoiceColors(r.business)
  const display = { ...invoice, business: r.business, client: r.client, logo_url: logo }
  return (
    <Document title={`Receipt ${r.invoice_number}`}>
      <Page
        size="A4"
        style={pdfStyles.page}
      >
        <PdfBrandHeader invoice={display} title="RECEIPT" />
        <Text>Invoice: {r.invoice_number}</Text>
        <Text>Received from: {r.client.name}</Text>
        <Text>{r.client.address}</Text>
        <Text>Date received: {r.date}</Text>
        <Text>Method: {r.method}</Text>
        <Text style={{ fontSize: 18, marginTop: 15, padding: 9, color: primary, backgroundColor: accent, fontWeight: 700 }}>
          Amount received: {r.amount}
        </Text>
        {payment.refunded_minor > 0 && (
          <Text>Refunded since receipt: {r.refunded}</Text>
        )}
        <Text style={{ marginTop: 15 }}>
          Remaining invoice balance at generation: {r.remaining}
        </Text>
        <Text style={{ marginTop: 20, fontSize: 9 }}>
          Business and client details are from the saved invoice.
        </Text>
      </Page>
    </Document>
  )
}
let queue: Promise<unknown> = Promise.resolve()
export async function exportReceipt(
  invoice: InvoiceBalance,
  payment: PaymentBalance,
  printTab?: Window | null,
) {
  if (printTab === null) throw new Error('Allow pop-ups to print the receipt.')
  const task = queue
    .catch(() => {})
    .then(async () => {
      registerInvoiceFonts()
      const path = invoice.business_snapshot.logo_path
      const logo = path ? await prepareLogo(await logoUrl(path)) : null
      return pdf(
        <ReceiptDocument invoice={invoice} payment={payment} logo={logo} />,
      ).toBlob()
    })
  queue = task
  try {
    const blob = await task
    if (printTab) {
      printTab.opener = null
      const url = URL.createObjectURL(blob)
      printTab.onload = () => {
        try {
          printTab.print()
        } catch {
          /* Native viewer also has Print. */
        }
      }
      printTab.location.href = url
      setTimeout(() => URL.revokeObjectURL(url), 120000)
    } else
      saveBlob(
        blob,
        `receipt-${invoice.invoice_number}-${payment.id.slice(0, 8)}.pdf`,
      )
  } catch (error) {
    printTab?.close()
    throw error
  }
}
