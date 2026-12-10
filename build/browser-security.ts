import type { Plugin } from 'vite'

export function publicBuildConfig(env: Record<string, string>) {
  const url = env.VITE_SUPABASE_URL?.trim() ?? ''
  const key = env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''
  if (!url && !key) return { url, key } // Offline build; login remains unconfigured.
  let validUrl = false
  try { const u = new URL(url); validUrl = u.protocol === 'https:' && !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash } catch { /* invalid */ }
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  try { publicKey ||= JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon' } catch { /* not a legacy anon JWT */ }
  if (!validUrl || !publicKey) throw new Error('Configure an HTTPS Supabase project URL and a publishable/legacy anon key only. Credential values are redacted.')
  return { url, key }
}

export function publicDemoConfig(env: Record<string, string>) {
  if (env.VITE_DEMO_MODE !== 'true')
    return { enabled: false, email: '', password: '' }
  const email = env.VITE_DEMO_EMAIL?.trim() ?? ''
  const password = env.VITE_DEMO_PASSWORD ?? ''
  if (!email || !password)
    throw new Error('Configure demo email and password when demo mode is enabled.')
  return { enabled: true, email, password }
}

export function browserSupabaseOnly(): Plugin {
  return {
    name: 'supabase-public-keys-only',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/@supabase/supabase-js/dist/index.mjs')) return
      // The isomorphic SDK recognizes server keys too. Remove that unnecessary
      // branch from the browser build, rather than exempting it from the scan.
      // This deliberately fails closed if an SDK update changes the source.
      const original = 'const isNewApiKey = (key) => key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");'
      if (!code.includes(original)) throw new Error('Supabase browser adapter needs review after SDK update.')
      return { code: code.replace(original, 'const isNewApiKey = (key) => key.startsWith("sb_publishable_");'), map: null }
    },
  }
}
