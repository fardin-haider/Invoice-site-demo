import { getSupabase } from '@/lib/supabase'
import { allRows } from '@/lib/query'
import { parseMoney } from '@/lib/money'
import type { ProductValues } from './schema'
export const listProducts = (owner: string) =>
  allRows((from, to) =>
    getSupabase()
      .from('products')
      .select('*')
      .eq('owner_id', owner)
      .is('deleted_at', null)
      .order('name')
      .order('id')
      .range(from, to),
  )
export async function saveProduct(
  owner: string,
  id: string | undefined,
  v: ProductValues,
) {
  const { price, ...values } = v
  const { error } = await getSupabase()
    .from('products')
    .upsert({
      ...values,
      sku: v.sku || null,
      tax_rate_id: v.tax_rate_id || null,
      unit_price_minor: parseMoney(price),
      currency: 'BDT',
      owner_id: owner,
      ...(id ? { id } : {}),
    })
  if (error) throw error
}
