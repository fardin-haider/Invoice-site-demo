import React from 'react'
import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { InvoiceHtml } from '../src/features/invoices/InvoiceHtml'
import { methodLabel } from '../src/lib/finance'
import { pdfFixture } from './pdf-fixture'

it.each([['cash', null, 'Cash'], ['bank', null, 'Bank'], ['bkash', null, 'bKash'], ['nagad', null, 'Nagad'], ['custom', 'Cheque', 'Cheque'], ['Cheque', null, 'Cheque']])('resolves %s consistently including public custom labels', (key, custom, label) => expect(methodLabel(key!, custom)).toBe(label))
it('renders an accessible public invoice and explicit refund history without a PDF viewer', () => {
  const html = renderToStaticMarkup(<InvoiceHtml invoice={{ ...pdfFixture, computed_status: 'partial', paid_minor: 9500, balance_due_minor: 2000, payments: [...pdfFixture.payments, { payment_date: '2026-10-19', amount_minor: -2000, method: 'custom', custom_method_label: 'Cheque' }] }} />)
  expect(html).toContain('>PARTIAL</text>')
  expect(html).toContain('<strong>Refund</strong>')
  expect(html).toContain('Cheque')
  expect(html).toContain('bKash')
  expect(html).toContain('Sample product')
  expect(html).not.toContain('<iframe')
  expect(html).not.toContain('<embed')
})
