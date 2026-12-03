import { allRows } from '@/lib/query'
import { getSupabase } from '@/lib/supabase'
import type { InvoiceValues } from './schema'
import type { InvoiceDisplay } from '@/types/entities'
import { loadSettings, logoUrl } from '@/features/settings/api'
export const listInvoices = (owner: string) =>
  allRows((from, to) =>
    getSupabase()
      .from('invoice_balances')
      .select('*')
      .eq('owner_id', owner)
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, to),
  )
export async function loadInvoice(owner: string, id: string) {
  const db = getSupabase()
  const [invoice, items, payments] = await Promise.all([
    db
      .from('invoice_balances')
      .select('*')
      .eq('owner_id', owner)
      .eq('id', id)
      .single(),
    db
      .from('invoice_items')
      .select('*')
      .eq('owner_id', owner)
      .eq('invoice_id', id)
      .is('deleted_at', null)
      .order('position'),
    allRows((from, to) =>
      db
        .from('payment_events')
        .select('*')
        .eq('owner_id', owner)
        .eq('invoice_id', id)
        .order('event_date')
        .order('id')
        .range(from, to),
    ),
  ])
  if (invoice.error || items.error) throw invoice.error || items.error
  return { invoice: invoice.data, items: items.data, payments }
}
async function write(body: unknown) {
  const { data } = await getSupabase().auth.getSession()
  if (!data.session) throw new Error('Sign in to continue.')
  const response = await fetch('/.netlify/functions/save-invoice', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => ({
    error:
      'Invoice functions are unavailable. Use Netlify Dev locally or deploy to Netlify.',
  }))
  if (!response.ok || !result.id)
    throw new Error(result.error || 'Could not save invoice.')
  return result.id as string
}
export const saveInvoice = (
  id: string | null,
  expected_updated_at: string | null,
  values: InvoiceValues,
  issue: boolean,
  expected_tax_versions: Record<string, string>,
) => write({ id, expected_updated_at, expected_tax_versions, values, issue })
export const voidInvoice = (id: string) => write({ action: 'void', id })
export async function updateInvoice(
  owner: string,
  id: string,
  values: { notes?: string; archived_at?: string | null },
) {
  const { error } = await getSupabase()
    .from('invoices')
    .update(values)
    .eq('owner_id', owner)
    .eq('id', id)
  if (error) throw error
}
export async function invoiceDisplay(
  owner: string,
  id: string,
): Promise<InvoiceDisplay> {
  const { invoice: i, items, payments } = await loadInvoice(owner, id)
  let business = i.business_snapshot
  let client = i.client_snapshot
  if (i.status === 'draft') {
    const settings = await loadSettings(owner)
    if (settings) business = settings
    const c = await getSupabase()
      .from('clients')
      .select('name,email,phone,address')
      .eq('id', i.client_id)
      .eq('owner_id', owner)
      .single()
    if (c.data) client = c.data
  }
  const { logo_path, ...displayBusiness } = business
  return {
    invoice_number: i.invoice_number,
    status: i.status,
    computed_status: i.computed_status,
    issue_date: i.issue_date,
    due_date: i.due_date,
    currency: i.currency,
    subtotal_minor: i.subtotal_minor,
    discount_minor: i.discount_minor,
    tax_minor: i.tax_minor,
    total_minor: i.total_minor,
    paid_minor: i.paid_minor,
    balance_due_minor: i.balance_due_minor,
    notes: i.notes,
    terms: i.terms,
    design_key: i.design_key,
    business: displayBusiness,
    client,
    items,
    payments: payments.map((p) => ({
      amount_minor: p.amount_minor,
      payment_date: p.event_date,
      method: p.method,
      custom_method_label: p.custom_method_label,
    })),
    logo_url: logo_path ? await logoUrl(logo_path) : null,
  }
}
export async function publicInvoice(token: string): Promise<InvoiceDisplay> {
  const response = await fetch(
    `/.netlify/functions/public-invoice?token=${encodeURIComponent(token)}`,
    { cache: 'no-store', referrerPolicy: 'no-referrer' },
  )
  const data = await response
    .json()
    .catch(() => ({ error: 'Public invoice service is unavailable.' }))
  if (!response.ok || !data.business)
    throw new Error(data.error || 'Invoice unavailable.')
  return data
}
