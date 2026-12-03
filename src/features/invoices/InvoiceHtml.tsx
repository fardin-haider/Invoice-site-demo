import type { InvoiceDisplay } from '@/types/entities'
import { formatMoney } from '@/lib/money'
import { methodLabel } from '@/lib/finance'
import { formatQuantity, lineAmount } from './pdf/presentation'
import { StatusWatermark } from './StatusWatermark'

export function InvoiceHtml({ invoice: i }: { invoice: InvoiceDisplay }) {
  const money = (value: number) => formatMoney(value, i.currency)
  return <article className="relative isolate overflow-hidden rounded-xl border bg-white p-5 text-slate-900 sm:p-10" style={{ fontFamily: 'Noto Bengali, sans-serif' }}>
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true"><StatusWatermark status={i.computed_status} /></div>
    <div className="mb-6 border-b pb-5">
      {i.logo_url && <img src={i.logo_url} alt="Business logo" className="mb-3 h-16 max-w-40 object-contain" />}
      <h2 className="text-xl font-bold">{i.business.business_name}</h2>
      <p className="whitespace-pre-line break-words text-sm">{i.business.address}</p>
      <p className="break-words text-sm">{[i.business.phone, i.business.email, i.business.website].filter(Boolean).join(' · ')}</p>
      {i.business.tax_id && <p className="text-sm">BIN / VAT: {i.business.tax_id}</p>}
    </div>
    <div className="mb-6 grid gap-4 text-sm sm:grid-cols-2">
      <section><h3 className="font-bold">Bill to</h3><p>{i.client.name}</p><p className="whitespace-pre-line">{i.client.address}</p><p className="break-words">{i.client.email}</p><p>{i.client.phone}</p></section>
      <section><p>Issue date: {i.issue_date}</p><p>Due date: {i.due_date || '—'}</p><p>Currency: {i.currency}</p></section>
    </div>
    <section aria-label="Invoice items" className="divide-y border-y">
      {i.items.map((item, index) => <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-4 text-sm">
        <div><p className="break-words font-semibold">{item.description}</p><p>{formatQuantity(item.quantity)} {item.unit} × {money(item.unit_price_minor)}</p><p>{item.tax_name} {item.tax_inclusive ? '(tax included)' : '(before tax)'}</p>{item.discount_minor > 0 && <p>Discount: {money(item.discount_minor)}</p>}</div>
        <p className="self-start font-semibold">{money(lineAmount(item))}</p>
      </div>)}
    </section>
    <dl className="my-6 space-y-2 text-sm">
      {([['Subtotal (before tax)', i.subtotal_minor], ['Discount', i.discount_minor], ['Tax', i.tax_minor], ['Total', i.total_minor], ['Net paid', i.paid_minor], [i.status === 'void' ? 'Voided balance' : 'Balance due', i.balance_due_minor]] as const).map(([label, value]) => <div key={label} className="flex justify-between gap-3 last:border-t last:pt-3 last:text-lg last:font-bold"><dt>{label}</dt><dd>{money(value)}</dd></div>)}
    </dl>
    {i.payments.length > 0 && <section className="mb-6"><h3 className="mb-2 font-bold">Payment history</h3><ul className="space-y-3 text-sm">{i.payments.map((p, index) => <li key={index} className="flex flex-wrap justify-between gap-2"><span>{p.payment_date} · <strong>{p.amount_minor < 0 ? 'Refund' : 'Payment'}</strong> · {methodLabel(p.method, p.custom_method_label)}</span><span>{money(p.amount_minor)}</span></li>)}</ul></section>}
    {([['Payment instructions', i.business.payment_instructions], ['Notes', i.notes], ['Terms & conditions', i.terms]] as const).map(([label, value]) => value && <section key={label} className="mt-5 text-sm"><h3 className="font-bold">{label}</h3><p className="whitespace-pre-line break-words">{value}</p></section>)}
  </article>
}
