import { createClient } from '@supabase/supabase-js'
export function serverSupabase() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Server configuration is missing.')
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
export const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store, max-age=0',
  'Netlify-CDN-Cache-Control': 'no-store',
  'CDN-Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=31536000',
}
export const MAX_RESPONSE_BYTES = 1024 * 1024
export function json(statusCode: number, data: unknown, extraHeaders: Record<string, string> = {}) {
  const body = JSON.stringify(data)
  if (Buffer.byteLength(body, 'utf8') > MAX_RESPONSE_BYTES)
    return { statusCode: 503, headers, body: JSON.stringify({ error: 'Response temporarily unavailable.' }) }
  return { statusCode, headers: { ...headers, ...extraHeaders }, body }
}
