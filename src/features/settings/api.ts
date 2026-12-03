import { getSupabase } from '@/lib/supabase'
import { settingsSchema, type SettingsValues } from './schema'
export const settingsKey = (owner: string) => ['settings', owner] as const
export async function loadSettings(owner: string) {
  const { data, error } = await getSupabase()
    .from('settings')
    .select('*')
    .eq('owner_id', owner)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw error
  return data
}
export async function saveSettings(owner: string, values: SettingsValues) {
  const { data, error } = await getSupabase()
    .from('settings')
    .upsert(
      { ...settingsSchema.parse(values), owner_id: owner, deleted_at: null },
      { onConflict: 'owner_id' },
    )
    .select()
    .single()
  if (error) throw error
  return data
}
export async function uploadLogo(owner: string, file: File) {
  const extensions: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
  }
  if (!extensions[file.type] || file.size > 2 * 1024 * 1024)
    throw new Error('Choose a PNG, JPG, or WebP image up to 2 MB.')
  const path = `${owner}/${crypto.randomUUID()}.${extensions[file.type]}`
  const { error } = await getSupabase()
    .storage.from('business-logos')
    .upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return path
}
export async function logoUrl(path: string) {
  const { data, error } = await getSupabase()
    .storage.from('business-logos')
    .createSignedUrl(path, 3600)
  if (error) throw error
  return data.signedUrl
}
