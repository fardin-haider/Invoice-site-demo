import { minor, signedMinor } from '@/lib/finance'
export function profit(salesBeforeTax: number, expenses: number) {
  return signedMinor(minor(salesBeforeTax) - minor(expenses))
}
export function cashResult(netCollected: number, expenses: number) {
  return signedMinor(minor(netCollected) - minor(expenses))
}
export function reportAmount(value: unknown) {
  if (typeof value !== 'string' || !/^-?\d+$/.test(value))
    throw new Error('Invalid financial report value.')
  return signedMinor(BigInt(value))
}
export type MonthReport = {
  month: string
  sales: number
  collected: number
  expenses: number
  profit: number
  cash: number
}
export type DashboardReport = {
  currency: string
  asOf: string
  sales: number
  collected: number
  outstanding: number
  overdue: number
  paidThisMonth: number
  months: MonthReport[]
}
export function parseReport(value: unknown): DashboardReport {
  if (!value || typeof value !== 'object')
    throw new Error('Report unavailable.')
  const r = value as Record<string, unknown>
  if (
    !Array.isArray(r.months) ||
    r.months.length !== 6 ||
    typeof r.currency !== 'string' ||
    typeof r.as_of !== 'string'
  )
    throw new Error('Invalid report.')
  return {
    currency: r.currency,
    asOf: r.as_of,
    sales: reportAmount(r.total_sales_minor),
    collected: reportAmount(r.collected_minor),
    outstanding: reportAmount(r.outstanding_minor),
    overdue: reportAmount(r.overdue_minor),
    paidThisMonth: reportAmount(r.paid_this_month_minor),
    months: r.months.map((m: Record<string, unknown>) => {
      if (typeof m.month !== 'string' || !/^\d{4}-\d{2}$/.test(m.month))
        throw new Error('Invalid report month.')
      const sales = reportAmount(m.sales_minor),
        collected = reportAmount(m.collected_minor),
        expenses = reportAmount(m.expenses_minor)
      const accrual = profit(sales, expenses),
        cash = cashResult(collected, expenses)
      if (
        accrual !== reportAmount(m.profit_minor) ||
        cash !== reportAmount(m.cash_minor)
      )
        throw new Error('Inconsistent report totals.')
      return {
        month: m.month,
        sales,
        collected,
        expenses,
        profit: accrual,
        cash,
      }
    }),
  }
}
