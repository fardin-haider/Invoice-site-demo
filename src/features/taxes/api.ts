import { getSupabase } from '@/lib/supabase'
import { allRows } from '@/lib/query'
import { parsePercent } from '@/lib/money'
import type { TaxValues } from './schema'
export const listTaxes = (owner: string) =>
  allRows((from, to) =>
    getSupabase()
      .from('tax_rates')
      .select('*')
      .eq('owner_id', owner)
      .is('deleted_at', null)
      .order('name')
      .order('id')
      .range(from, to),
  )
export async function saveTax(
  owner: string,
  id: string | undefined,
  v: TaxValues,
) {
  const { error } = await getSupabase()
    .from('tax_rates')
    .upsert({
      owner_id: owner,
      name: v.name,
      rate_bps: parsePercent(v.percentage),
      is_inclusive: v.is_inclusive,
      ...(id ? { id } : {}),
    })
  if (error) throw error
}
