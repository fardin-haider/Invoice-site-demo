// @vitest-environment jsdom
import React from 'react'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  listInvoices: vi.fn(),
  listPayments: vi.fn(),
  listEvents: vi.fn(),
}))
vi.mock('../src/features/auth/AuthProvider', () => ({
  useAuth: () => ({ session: { user: { id: 'owner' } } }),
}))
vi.mock('../src/lib/supabase', () => ({
  getSupabase: () => ({ from: () => ({ insert: mocks.insert }) }),
}))
vi.mock('../src/features/invoices/api', () => ({
  listInvoices: mocks.listInvoices,
  loadInvoice: vi.fn(),
}))
vi.mock('../src/features/payments/api', async () => ({
  ...(await vi.importActual('../src/features/payments/api')),
  listPayments: mocks.listPayments,
  listEvents: mocks.listEvents,
}))
import { PaymentManager } from '../src/features/payments/PaymentManager'
const invoice = {
  id: 'invoice',
  owner_id: 'owner',
  client_id: 'client',
  client_snapshot: { name: 'Client' },
  invoice_number: 'INV-1',
  currency: 'BDT',
  status: 'issued',
  balance_due_minor: 7000,
  paid_minor: 3000,
  computed_status: 'partial',
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.listInvoices.mockResolvedValue([invoice])
  mocks.listPayments.mockResolvedValue([])
  mocks.listEvents.mockResolvedValue([])
  mocks.insert.mockResolvedValue({ error: null })
})
afterEach(cleanup)
function setup(invoiceId?: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    React.createElement(
      QueryClientProvider,
      { client: qc },
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PaymentManager, { invoiceId }),
      ),
    ),
  )
  return userEvent.setup()
}
it('rejects an overpayment from the invoice form without sending an insert, then saves exact valid money', async () => {
  const user = setup('invoice')
  await user.click(
    await screen.findByRole('button', { name: 'Record payment' }),
  )
  await user.type(screen.getByLabelText('Amount (BDT)'), '70.01')
  await user.click(screen.getByRole('button', { name: 'Save payment' }))
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    expect.stringContaining('exceeds'),
  )
  expect(mocks.insert).not.toHaveBeenCalled()
  await user.clear(screen.getByLabelText('Amount (BDT)'))
  await user.type(screen.getByLabelText('Amount (BDT)'), '70.00')
  await user.selectOptions(screen.getByLabelText('Method'), 'custom')
  await user.type(screen.getByLabelText('Custom method label'), 'Cheque')
  await user.type(screen.getByLabelText('Reference (private)'), 'ref-123')
  await user.click(screen.getByRole('button', { name: 'Save payment' }))
  await waitFor(() =>
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        invoice_id: 'invoice',
        owner_id: 'owner',
        amount_minor: 7000,
        currency: 'BDT',
        method: 'custom',
        custom_method_label: 'Cheque',
        reference: 'ref-123',
      }),
    ),
  )
  expect(await screen.findByText('Payment recorded.')).toBeTruthy()
})
it('Payments page requires choosing an issued invoice', async () => {
  const user = setup()
  await user.click(
    await screen.findByRole('button', { name: 'Record payment' }),
  )
  await user.selectOptions(screen.getByLabelText('Invoice'), 'invoice')
  await user.type(screen.getByLabelText('Amount (BDT)'), '10.50')
  await user.selectOptions(screen.getByLabelText('Method'), 'bkash')
  await user.click(screen.getByRole('button', { name: 'Save payment' }))
  await waitFor(() =>
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ amount_minor: 1050, method: 'bkash' }),
    ),
  )
})
it('draft and void invoice pages disable payment entry', async () => {
  for (const status of ['draft', 'void']) {
    mocks.listInvoices.mockResolvedValue([{ ...invoice, status }])
    setup('invoice')
    expect(
      (
        (await screen.findByRole('button', {
          name: 'Record payment',
        })) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
    cleanup()
  }
})
