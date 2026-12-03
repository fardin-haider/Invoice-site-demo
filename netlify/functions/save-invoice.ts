import type { Handler } from '@netlify/functions'
import { z } from 'zod'
import { serverSupabase, json } from './lib/server'
import { saveRequestSchema } from '../../src/features/invoices/schema'
import { safeInvoiceError } from './lib/errors'
import { calculateLine } from '../../src/lib/money'
export const MAX_BODY_BYTES = 250000
export const handler: Handler = async (event) => {
  if (event.httpMethod !== 'POST')
    return json(405, { error: 'Method not allowed.' }, { Allow: 'POST' })
  const token = (event.headers.authorization ?? '').match(/^Bearer ([A-Za-z0-9_.-]{1,8192})$/i)?.[1]
  if (!token) return json(401, { error: 'Sign in to continue.' })
  if (event.isBase64Encoded) return json(415, { error: 'Send UTF-8 JSON.' })
  if (!event.body) return json(400, { error: 'Invalid request size.' })
  if (Buffer.byteLength(event.body, 'utf8') > MAX_BODY_BYTES)
    return json(413, { error: 'Request is too large.' })
  if (!/^application\/json(?:\s*;|$)/i.test(event.headers['content-type'] ?? ''))
    return json(415, { error: 'Send application/json.' })
  try {
    const supabase = serverSupabase()
    const { data: auth, error: authError } = await supabase.auth.getUser(token)
    if (authError || !auth.user)
      return json(401, { error: 'Sign in to continue.' })
    let raw: unknown
    try {
      raw = JSON.parse(event.body)
    } catch {
      return json(400, { error: 'Invalid JSON.' })
    }
    if (
      typeof raw === 'object' &&
      raw &&
      'action' in raw &&
      raw.action === 'void'
    ) {
      const input = z
        .object({ action: z.literal('void'), id: z.uuid() })
        .parse(raw)
      const result = await supabase.rpc('void_invoice', {
        p_owner: auth.user.id,
        p_id: input.id,
      })
      return result.error
        ? json(400, { error: safeInvoiceError(result.error.message) ?? 'Could not save the invoice. Check the details and try again.' })
        : json(200, { id: input.id })
    }
    const input = saveRequestSchema.parse(raw)
    const taxIds = [...new Set(input.values.items.flatMap(item => item.tax_rate_id ? [item.tax_rate_id] : []))]
    const rates = taxIds.length ? await supabase
      .from('tax_rates')
      .select('id,name,rate_bps,is_inclusive,updated_at')
      .eq('owner_id', auth.user.id)
      .is('deleted_at', null)
      .in('id', taxIds)
      .limit(100) : { data: [], error: null }
    if (rates.error) return json(503, { error: 'Could not load tax rates.' })
    const items = input.values.items.map((item, position) => {
      const tax = item.tax_rate_id
        ? rates.data.find((t) => t.id === item.tax_rate_id)
        : null
      if (item.tax_rate_id && !tax)
        throw new Error(
          'A selected tax rate is unavailable. Reload and try again.',
        )
      if (tax && input.expected_tax_versions[tax.id] !== tax.updated_at)
        throw new Error(
          'A tax rate changed since the preview. Reload and try again.',
        )
      const totals = calculateLine({
        ...item,
        tax_rate_bps: tax?.rate_bps ?? 0,
        tax_inclusive: tax?.is_inclusive ?? false,
      })
      return {
        ...totals,
        position,
        product_id: item.product_id,
        tax_rate_id: item.tax_rate_id,
        description: item.description,
        unit: item.unit,
        tax_name: tax?.name ?? '',
        tax_rate_bps: tax?.rate_bps ?? 0,
        tax_inclusive: tax?.is_inclusive ?? false,
      }
    })
    const { items: _items, ...document } = input.values
    const result = await supabase.rpc('save_invoice', {
      p_owner: auth.user.id,
      p_id: input.id,
      p_document: {
        ...document,
        expected_updated_at: input.expected_updated_at,
      },
      p_items: items,
      p_issue: input.issue,
    })
    if (result.error) return json(400, { error: safeInvoiceError(result.error.message) ?? 'Could not save the invoice. Check the details and try again.' })
    const savedId = z.uuid().safeParse(result.data)
    if (!savedId.success) return json(503, { error: 'Could not save the invoice. Please try again.' })
    return json(200, { id: savedId.data })
  } catch (error) {
    if (error instanceof z.ZodError)
      return json(400, { error: 'Invalid invoice details. Check the fields and try again.' })
    const safe = error instanceof Error ? safeInvoiceError(error.message) : null
    if (safe) return json(400, { error: safe })
    return json(503, { error: 'Could not save the invoice. Please try again.' })
  }
}
