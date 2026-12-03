import { getSupabase } from '@/lib/supabase'
import { allRows } from '@/lib/query'
import { methodFields, positiveAmount, validDate } from '@/lib/finance'
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024
export const RECEIPT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
]
export const RECEIPT_URL_SECONDS = 300
export const listExpenses = (owner: string) =>
  allRows((from, to) =>
    getSupabase()
      .from('expenses')
      .select('*')
      .eq('owner_id', owner)
      .is('deleted_at', null)
      .order('expense_date', { ascending: false })
      .order('id')
      .range(from, to),
  )
export async function validateReceipt(
  file: Pick<File, 'type' | 'size' | 'slice'>,
) {
  if (!RECEIPT_TYPES.includes(file.type))
    throw new Error('Choose a PNG, JPEG, WebP, GIF or PDF receipt.')
  if (file.size === 0 || file.size > RECEIPT_MAX_BYTES)
    throw new Error('Receipt must be nonempty and no larger than 5 MB.')
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const text = new TextDecoder().decode(b)
  const valid =
    file.type === 'application/pdf'
      ? text.startsWith('%PDF-')
      : file.type === 'image/png'
        ? [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => b[i] === v)
        : file.type === 'image/jpeg'
          ? b[0] === 255 && b[1] === 216 && b[2] === 255
          : file.type === 'image/gif'
            ? text.startsWith('GIF87a') || text.startsWith('GIF89a')
            : text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP'
  if (!valid)
    throw new Error('Receipt contents do not match its image/PDF type.')
}
export async function uploadReceipt(owner: string, file: File) {
  await validateReceipt(file)
  const extensions: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'application/pdf': 'pdf',
  }
  const path = `${owner}/${crypto.randomUUID()}.${extensions[file.type]}`
  const { error } = await getSupabase()
    .storage.from('expense-receipts')
    .upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return path
}
export async function receiptUrl(path: string) {
  const { data, error } = await getSupabase()
    .storage.from('expense-receipts')
    .createSignedUrl(path, RECEIPT_URL_SECONDS)
  if (error) throw error
  return data.signedUrl
}
export type ExpenseInput = {
  date: string
  description: string
  category: string
  vendor: string
  amount: string
  method: string
  customLabel: string
  receiptPath: string | null
}
export function expenseValues(v: ExpenseInput) {
  if (!v.description.trim() || v.description.trim().length > 1000)
    throw new Error('Description is required (up to 1,000 characters).')
  if (!v.category.trim() || v.category.trim().length > 100)
    throw new Error('Category is required (up to 100 characters).')
  if (v.vendor.trim().length > 200) throw new Error('Vendor name is too long.')
  return {
    expense_date: validDate(v.date),
    description: v.description.trim(),
    category: v.category.trim(),
    vendor_name: v.vendor.trim(),
    amount_minor: positiveAmount(v.amount),
    ...methodFields(v.method, v.customLabel),
    receipt_path: v.receiptPath,
  }
}
export async function saveExpense(
  owner: string,
  id: string | null,
  v: ExpenseInput,
) {
  const values = expenseValues(v)
  const db = getSupabase()
  const result = id
    ? await db
        .from('expenses')
        .update(values)
        .eq('id', id)
        .eq('owner_id', owner)
        .is('deleted_at', null)
        .select('id')
        .single()
    : await db
        .from('expenses')
        .insert({ ...values, owner_id: owner, currency: 'BDT' })
        .select('id')
        .single()
  if (result.error) throw result.error
}
export async function deleteExpense(owner: string, id: string) {
  const { error } = await getSupabase()
    .from('expenses')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .eq('owner_id', owner)
    .is('deleted_at', null)
    .select('id')
    .single()
  if (error) throw error
}
