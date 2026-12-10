const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''
const demoEmail = import.meta.env.VITE_DEMO_EMAIL?.trim() ?? ''
const demoPassword = import.meta.env.VITE_DEMO_PASSWORD ?? ''
function validUrl(value: string) {
  try { return ['https:', 'http:'].includes(new URL(value).protocol) && !value.includes('YOUR_PROJECT') } catch { return false }
}
// Reject privileged JWTs even if someone mistakenly configures one at build time.
function anonJwt(value: string) {
  try {
    const part = value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(part)).role === 'anon'
  } catch { return false }
}
export const env = {
  url,
  anonKey,
  configured: validUrl(url) && (/^sb_publishable_[A-Za-z0-9_-]+$/.test(anonKey) || anonJwt(anonKey)),
  demoMode: import.meta.env.VITE_DEMO_MODE === 'true',
  demoEmail,
  demoPassword,
}
