import { getSupabase } from '@/lib/supabase'
import { allRows } from '@/lib/query'
import { listClients } from '@/features/clients/api'
import { listProducts } from '@/features/products/api'
import { listTaxes } from '@/features/taxes/api'
import { MAX_FILE_BYTES, MAX_ROWS } from './limits'
import type { ImportContext, ImportKind, ImportRecord } from './validation'

export async function importContext(owner: string): Promise<ImportContext> {
  const [clients, products, taxes] = await Promise.all([listClients(owner), listProducts(owner), listTaxes(owner)])
  return { clients, products, taxes }
}
export const importHistory = (owner: string) => allRows((from, to) => getSupabase().from('activity_log').select('*').eq('owner_id', owner).eq('action', 'data_import').is('deleted_at', null).order('created_at', { ascending: false }).order('id').range(from, to))
export async function commitImport(kind: ImportKind, rows: ImportRecord[], batchId: string, filename: string) {
  if (!rows.length || rows.length > MAX_ROWS || new TextEncoder().encode(JSON.stringify(rows)).length > MAX_FILE_BYTES) throw new Error('Import exceeds 2,000 rows or the 5 MiB transaction limit. Use a smaller file.')
  const { data, error } = await getSupabase().rpc('import_records', { p_kind: kind, p_rows: rows, p_batch_id: batchId, p_filename: filename })
  if (error) throw error
  return data
}
export async function undoImport(batchId: string) {
  const { data, error } = await getSupabase().rpc('undo_import', { p_batch_id: batchId })
  if (error) throw error
  return data
}
