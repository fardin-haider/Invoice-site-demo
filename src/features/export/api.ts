import { listInvoices } from '@/features/invoices/api'
import { listEvents } from '@/features/payments/api'
import { listClients } from '@/features/clients/api'
import { listProducts } from '@/features/products/api'
import { listExpenses } from '@/features/expenses/api'
import { listTaxes } from '@/features/taxes/api'
import { methodLabel } from '@/lib/finance'
import { amountCell as amount, dateInRange, exportDate as date, type ExportDataset } from './format'

export async function loadExport(owner: string, from: string, to: string): Promise<ExportDataset[]> {
  const [invoices, events, clients, products, expenses, taxes] = await Promise.all([
    listInvoices(owner), listEvents(owner), listClients(owner), listProducts(owner), listExpenses(owner), listTaxes(owner),
  ])
  const activeInvoices = invoices.filter(i => !i.deleted_at)
  const invoiceMap = new Map(activeInvoices.map(i => [i.id, i]))
  const clientMap = new Map(clients.map(c => [c.id, c.name]))
  const taxMap = new Map(taxes.map(t => [t.id, t.name]))
  const inRange = (value: string) => dateInRange(value, from, to)
  const transactionRows = (kind: 'payment' | 'refund') => events.filter(e => e.kind === kind && invoiceMap.has(e.invoice_id) && inRange(e.event_date)).map(e => [
    e.id, e.payment_id, invoiceMap.get(e.invoice_id)!.invoice_number || '', date(e.event_date), kind === 'refund' ? 'Refund' : 'Payment', amount(Math.abs(e.amount_minor)), e.currency, methodLabel(e.method, e.custom_method_label),
  ])
  return [
    { name: 'Invoices', headers: ['ID', 'Invoice number', 'Client', 'Issue date', 'Due date', 'Lifecycle status', 'Computed status', 'Currency', 'Subtotal', 'Discount', 'Tax', 'Total', 'Net paid', 'Balance due'], rows: activeInvoices.filter(i => inRange(i.issue_date)).map(i => [i.id, i.invoice_number || '', i.client_snapshot?.name || clientMap.get(i.client_id) || '', date(i.issue_date), date(i.due_date), i.status, i.computed_status, i.currency, amount(i.subtotal_minor), amount(i.discount_minor), amount(i.tax_minor), amount(i.total_minor), amount(i.paid_minor), amount(i.balance_due_minor)]) },
    { name: 'Payments', headers: ['ID', 'Payment ID', 'Invoice number', 'Date', 'Kind', 'Amount', 'Currency', 'Method'], rows: transactionRows('payment') },
    { name: 'Refunds', headers: ['ID', 'Payment ID', 'Invoice number', 'Date', 'Kind', 'Amount', 'Currency', 'Method'], rows: transactionRows('refund') },
    { name: 'Clients', headers: ['ID', 'Name', 'Email', 'Phone', 'Address', 'Notes', 'Created date', 'Archived'], rows: clients.filter(c => !c.deleted_at && inRange(c.created_at)).map(c => [c.id, c.name, c.email || '', c.phone || '', c.address || '', c.notes || '', date(c.created_at), c.archived_at ? 'Yes' : 'No']) },
    { name: 'Products', headers: ['ID', 'Name', 'SKU', 'Description', 'Unit', 'Price', 'Currency', 'Tax rate', 'Created date'], rows: products.filter(p => !p.deleted_at && inRange(p.created_at)).map(p => [p.id, p.name, p.sku || '', p.description || '', p.unit, amount(p.unit_price_minor), p.currency, p.tax_rate_id ? taxMap.get(p.tax_rate_id) || '' : '', date(p.created_at)]) },
    { name: 'Expenses', headers: ['ID', 'Date', 'Description', 'Category', 'Vendor', 'Amount', 'Currency', 'Method'], rows: expenses.filter(e => !e.deleted_at && inRange(e.expense_date)).map(e => [e.id, date(e.expense_date), e.description, e.category, e.vendor_name, amount(e.amount_minor), e.currency, methodLabel(e.method, e.custom_method_label)]) },
  ]
}
