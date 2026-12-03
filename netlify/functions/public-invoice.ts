import type { Handler } from '@netlify/functions'
import { serverSupabase, json } from './lib/server'
export const NOT_FOUND = { error: 'Invoice not found.' }
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'GET')
    return json(405, { error: 'Method not allowed.' }, { Allow: 'GET' })
  if (event.body || event.isBase64Encoded) return json(400, { error: 'GET requests must not have a body.' })
  if ((event.multiValueQueryStringParameters?.token?.length ?? 1) !== 1) return json(404, NOT_FOUND)
  const token = event.queryStringParameters?.token ?? ''
  if (!/^[0-9a-f]{64}$/.test(token)) return json(404, NOT_FOUND)
  try {
    const supabase = serverSupabase()
    const { data, error } = await supabase.rpc('public_invoice_lookup', {
      p_token: token,
    })
    if (error) return json(503, { error: 'Invoice temporarily unavailable.' })
    if (!data?.document || Array.isArray(data.document)) return json(404, NOT_FOUND)
    let logo_url: string | null = null
    if (data.logo_path) {
      const signed = await supabase.storage
        .from('business-logos')
        .createSignedUrl(data.logo_path, 300)
      if (signed.error)
        return json(503, { error: 'Invoice temporarily unavailable.' })
      logo_url = signed.data.signedUrl
    }
    // SQL builds an explicit allowlist; no rows, identifiers, tokens or internal paths are spread here.
    const d = data.document
    return json(200, {
      invoice_number: d.invoice_number,
      status: d.status,
      computed_status: d.computed_status,
      issue_date: d.issue_date,
      due_date: d.due_date,
      currency: d.currency,
      design_key: d.design_key,
      subtotal_minor: d.subtotal_minor,
      discount_minor: d.discount_minor,
      tax_minor: d.tax_minor,
      total_minor: d.total_minor,
      paid_minor: d.paid_minor,
      balance_due_minor: d.balance_due_minor,
      notes: d.notes,
      terms: d.terms,
      business: pickScalars(d.business, ['business_name','address','phone','email','website','tax_id','primary_color','accent_color','payment_instructions']),
      client: pickScalars(d.client, ['name','email','phone','address']),
      items: (d.items ?? []).map((item: Record<string, unknown>) => pickScalars(item, ['description','quantity','unit','unit_price_minor','tax_name','tax_rate_bps','tax_inclusive','subtotal_minor','discount_minor','tax_minor','total_minor'])),
      payments: (d.payments ?? []).map(
        (payment: {
          payment_date: string
          amount_minor: number
          method: string
          custom_method_label?: string | null
        }) => ({
          payment_date: payment.payment_date,
          amount_minor: payment.amount_minor,
          method:
            payment.method === 'custom'
              ? payment.custom_method_label || 'Custom'
              : payment.method,
        }),
      ),
      logo_url,
    })
  } catch {
    return json(503, { error: 'Invoice temporarily unavailable.' })
  }
}

// A second allowlist at the HTTP boundary protects against future SQL projection drift.
function pickScalars(value: Record<string, unknown> | null | undefined, keys: string[]) {
  return Object.fromEntries(keys.flatMap(key => {
    const v = value?.[key]
    return v === null || ['string','number','boolean'].includes(typeof v) ? [[key, v]] : []
  }))
}
