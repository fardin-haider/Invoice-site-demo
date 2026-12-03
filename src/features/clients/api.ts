import { getSupabase } from '@/lib/supabase'
import { allRows } from '@/lib/query'
import type { ClientValues } from './schema'
export const listClients = (owner: string) =>
  allRows((from, to) =>
    getSupabase()
      .from('clients')
      .select('*')
      .eq('owner_id', owner)
      .order('name')
      .order('id')
      .range(from, to),
  )
export async function saveClient(
  owner: string,
  id: string | undefined,
  values: ClientValues,
) {
  const { error } = await getSupabase()
    .from('clients')
    .upsert({ ...values, owner_id: owner, ...(id ? { id } : {}) })
  if (error) throw error
}
export async function updateClient(
  owner: string,
  id: string,
  values: { archived_at?: string | null; deleted_at?: string | null },
) {
  const { error } = await getSupabase()
    .from('clients')
    .update(values)
    .eq('id', id)
    .eq('owner_id', owner)
  if (error) throw error
}
