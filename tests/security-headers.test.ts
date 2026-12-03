import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { contentSecurityPolicy, securityHeaders } from '../build/security-headers'

it('restricts CSP to exact project API/storage and required browser capabilities', () => {
  const csp = contentSecurityPolicy('https://example.supabase.co')
  expect(csp).toContain("default-src 'none'")
  expect(csp).toContain("script-src 'self'")
  expect(csp).not.toContain("'unsafe-eval'")
  expect(csp).not.toContain('*.supabase')
  expect(csp).toContain("connect-src 'self' blob: data: https://example.supabase.co")
  expect(csp).toContain('https://example.supabase.co/storage/v1/object/')
  expect(csp).toContain("worker-src 'self' blob:")
  expect(csp).toContain('frame-src blob:')
  expect(csp).toContain("frame-ancestors 'none'")
  expect(contentSecurityPolicy('')).not.toContain('https:')
})
it('keeps baseline headers, HTTPS HSTS and public noindex/no-store in Netlify config', () => {
  const config = readFileSync('netlify.toml', 'utf8')
  for (const name of ['Content-Security-Policy','Strict-Transport-Security','X-Content-Type-Options','Referrer-Policy','Permissions-Policy','X-Frame-Options']) expect(config).toContain(name)
  expect(config).toContain('noindex, nofollow, noarchive')
  expect(config).toContain('Cache-Control = "no-store"')
  expect(config).not.toContain('includeSubDomains')
})

it('embeds the full document policy as a fallback without unsupported frame-ancestors meta', () => {
  const transform = securityHeaders('https://example.supabase.co').transformIndexHtml as Function
  const [meta] = transform()
  expect(meta.injectTo).toBe('head-prepend')
  expect(meta.attrs['http-equiv']).toBe('Content-Security-Policy')
  expect(meta.attrs.content).toContain("default-src 'none'")
  expect(meta.attrs.content).toContain('https://example.supabase.co')
  expect(meta.attrs.content).not.toContain('frame-ancestors')
})
