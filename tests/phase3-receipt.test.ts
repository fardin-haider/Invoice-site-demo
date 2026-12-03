import { it, expect } from 'vitest'
import React from 'react'
import { resolve } from 'node:path'
import { renderToBuffer } from '@react-pdf/renderer'
import { registerInvoiceFonts } from '../src/features/invoices/pdf/InvoiceDocument'
import { ReceiptDocument, receiptData } from '../src/features/payments/receipt'
import { pdfFixture } from './pdf-fixture'
import type { InvoiceBalance, PaymentBalance } from '../src/types/entities'
const invoice = {
  ...pdfFixture,
  id: 'invoice-id',
  business_snapshot: pdfFixture.business,
  client_snapshot: pdfFixture.client,
  balance_due_minor: 3000,
} as unknown as InvoiceBalance
const payment = {
  id: 'payment-id',
  invoice_id: 'invoice-id',
  amount_minor: 5000,
  refunded_minor: 1000,
  net_minor: 4000,
  currency: 'BDT',
  method: 'custom',
  custom_method_label: 'Cheque',
  payment_date: '2026-10-19',
} as PaymentBalance
it('receipt uses saved snapshots with original amount, method/date and current remaining balance', () => {
  const r = receiptData(invoice, payment)
  expect(r.business).toEqual(pdfFixture.business)
  expect(r.client).toEqual(pdfFixture.client)
  expect(r.invoice_number).toBe(pdfFixture.invoice_number)
  expect(r.amount).toBe('৳50.00')
  expect(r.method).toBe('Cheque')
  expect(r.date).toBe('2026-10-19')
  expect(r.remaining).toBe('৳30.00')
  expect(r.refunded).toBe('৳10.00')
  expect(() => receiptData({ ...invoice, id: 'wrong' }, payment)).toThrow(
    'match',
  )
  expect(() => receiptData({ ...invoice, status: 'draft' }, payment)).toThrow(
    'match',
  )
})
it.each(['clean', 'classic', 'modern'] as const)('renders a %s receipt with embedded Bengali font and no watermark', async (design_key) => {
  registerInvoiceFonts(resolve('public/fonts'))
  const types: string[] = [], colors: string[] = []
  type Node = { type?: string; style?: { color?: string }; children?: Node[] }
  function inspect(node: Node) {
    if (node.type) types.push(node.type)
    if (node.style?.color) colors.push(node.style.color)
    node.children?.forEach(inspect)
  }
  const document = React.cloneElement(ReceiptDocument({ invoice: { ...invoice, design_key }, payment }), {
    onRender: (result: unknown) => { inspect((result as { _INTERNAL__LAYOUT__DATA_: Node })._INTERNAL__LAYOUT__DATA_) },
  })
  const b = await renderToBuffer(document)
  expect(types).not.toContain('SVG')
  expect(colors).toContain(pdfFixture.business.primary_color)
  expect(b.subarray(0, 4).toString()).toBe('%PDF')
  expect(b.toString('latin1')).toContain('/FontFile2')
  expect(b.length).toBeGreaterThan(5000)
})
