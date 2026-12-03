import { expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ invoices: vi.fn(), events: vi.fn(), clients: vi.fn(), products: vi.fn(), expenses: vi.fn(), taxes: vi.fn() }))
vi.mock('../src/features/invoices/api', () => ({ listInvoices: mocks.invoices }))
vi.mock('../src/features/payments/api', () => ({ listEvents: mocks.events }))
vi.mock('../src/features/clients/api', () => ({ listClients: mocks.clients }))
vi.mock('../src/features/products/api', () => ({ listProducts: mocks.products }))
vi.mock('../src/features/expenses/api', () => ({ listExpenses: mocks.expenses }))
vi.mock('../src/features/taxes/api', () => ({ listTaxes: mocks.taxes }))
import { loadExport } from '../src/features/export/api'
import { cellText } from '../src/features/export/format'

it('exports current computed balances, independent transaction dates, active rows and resolved labels', async () => {
  mocks.invoices.mockResolvedValue([{ id: 'i', client_id: 'c', invoice_number: 'INV-1', client_snapshot: { name: 'Saved client' }, issue_date: '2026-10-01', due_date: '2026-11-01', status: 'issued', computed_status: 'partial', currency: 'BDT', subtotal_minor: 10000, discount_minor: 0, tax_minor: 0, total_minor: 10000, paid_minor: 8000, balance_due_minor: 2000, deleted_at: null }])
  mocks.events.mockResolvedValue([
    { id: 'p', payment_id: 'p', invoice_id: 'i', event_date: '2026-10-01', kind: 'payment', amount_minor: 10000, currency: 'BDT', method: 'bkash' },
    { id: 'r', payment_id: 'p', invoice_id: 'i', event_date: '2026-10-19', kind: 'refund', amount_minor: -2000, currency: 'BDT', method: 'custom', custom_method_label: 'Cheque' },
    { id: 'deleted-invoice-event', invoice_id: 'deleted', event_date: '2026-10-19', kind: 'payment', amount_minor: 5000 },
  ])
  mocks.clients.mockResolvedValue([{ id: 'c', name: 'Current client', created_at: '2026-10-18T18:00:00Z', archived_at: '2026-10-19', deleted_at: null }, { id: 'deleted', name: 'Deleted client', created_at: '2026-10-19', deleted_at: '2026-10-19' }])
  mocks.products.mockResolvedValue([]); mocks.taxes.mockResolvedValue([]); mocks.expenses.mockResolvedValue([])
  const filtered = await loadExport('owner', '2026-10-19', '2026-10-19')
  expect(filtered.find(d => d.name === 'Invoices')!.rows).toHaveLength(0)
  expect(filtered.find(d => d.name === 'Payments')!.rows).toHaveLength(0)
  expect(filtered.find(d => d.name === 'Refunds')!.rows[0].map(cellText)).toEqual(['r', 'p', 'INV-1', '19/10/2026', 'Refund', '20.00', 'BDT', 'Cheque'])
  expect(filtered.find(d => d.name === 'Clients')!.rows).toHaveLength(1)
  const all = await loadExport('owner', '', '')
  expect(all.find(d => d.name === 'Invoices')!.rows[0].map(cellText)).toEqual(['i', 'INV-1', 'Saved client', '01/10/2026', '01/11/2026', 'issued', 'partial', 'BDT', '100.00', '0.00', '0.00', '100.00', '80.00', '20.00'])
  expect(all.find(d => d.name === 'Payments')!.rows[0][7]).toBe('bKash')
  for (const fn of Object.values(mocks)) expect(fn).toHaveBeenCalledWith('owner')
})
