import { getSupabase } from '@/lib/supabase'
import { listInvoices } from '@/features/invoices/api'
import { listEvents } from '@/features/payments/api'
import { listExpenses } from '@/features/expenses/api'
import { parseReport } from './math'
export async function loadDashboard(owner: string, currency: string) {
  const [report, invoices, events, expenses] = await Promise.all([
    getSupabase().rpc('dashboard_report', { p_currency: currency }),
    listInvoices(owner),
    listEvents(owner),
    listExpenses(owner),
  ])
  if (report.error) throw report.error
  const issued = invoices.filter((i) => i.status === 'issued')
  const ids = new Set(
    issued.filter((i) => i.currency === currency).map((i) => i.id),
  )
  return {
    report: parseReport(report.data),
    invoices: issued.filter((i) => i.currency === currency).slice(0, 5),
    events: events
      .filter((e) => ids.has(e.invoice_id))
      .slice(0, 5)
      .map((e) => ({
        ...e,
        invoice_number: issued.find((i) => i.id === e.invoice_id)
          ?.invoice_number,
      })),
    currencies: [
      ...new Set([
        'BDT',
        ...issued.map((i) => i.currency),
        ...expenses.map((e) => e.currency),
      ]),
    ].sort(),
  }
}
