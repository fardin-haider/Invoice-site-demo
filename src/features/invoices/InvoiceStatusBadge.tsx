import type { InvoiceBalance } from '@/types/entities'
const colors = {
  draft: 'bg-slate-100 text-slate-700',
  unpaid: 'bg-amber-100 text-amber-800',
  partial: 'bg-blue-100 text-blue-800',
  paid: 'bg-emerald-100 text-emerald-800',
  overdue: 'bg-red-100 text-red-800',
  void: 'bg-zinc-200 text-zinc-700',
}
export function InvoiceStatusBadge({
  status,
}: {
  status: InvoiceBalance['computed_status']
}) {
  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-medium capitalize ${colors[status]}`}
    >
      {status}
    </span>
  )
}
