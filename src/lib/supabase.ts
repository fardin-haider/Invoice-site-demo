import { createClient } from '@supabase/supabase-js'
import { env } from './env'
import type { Database } from '@/types/database'
export const supabase = env.configured ? createClient<Database>(env.url, env.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
}) : null
export function getSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Follow the README setup steps.')
  return supabase
}
