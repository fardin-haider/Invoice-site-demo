import type { Plugin } from 'vite'

export function contentSecurityPolicy(supabaseUrl: string) {
  const origin = supabaseUrl ? new URL(supabaseUrl).origin : ''
  return [
    "default-src 'none'",
    // React-PDF Yoga uses WebAssembly; allow WASM compilation without JS eval.
    "script-src 'self' 'wasm-unsafe-eval'",
    // React style props (PDF sizing, branding colors) require inline styles, never inline scripts.
    "style-src 'self' 'unsafe-inline'",
    ["connect-src 'self' blob: data:", origin].filter(Boolean).join(' '),
    ["img-src 'self' blob: data:", origin ? `${origin}/storage/v1/object/` : ''].filter(Boolean).join(' '),
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "frame-src blob:",
    "object-src blob:",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}
export function securityHeaders(supabaseUrl: string): Plugin {
  return {
    name: 'security-headers',
    apply: 'build',
    transformIndexHtml() {
      // Keep the full document policy enforced even if host-specific header
      // merging changes. frame-ancestors is HTTP-only and stays in both headers.
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy',
        content: contentSecurityPolicy(supabaseUrl).replace("; frame-ancestors 'none'", '') }, injectTo: 'head-prepend' }]
    },
    generateBundle() {
      // Netlify does not interpolate env vars in netlify.toml header values.
      // Generate the full policy with the exact validated project origin.
      this.emitFile({type:'asset',fileName:'_headers',source:
        `/*\n  Content-Security-Policy: ${contentSecurityPolicy(supabaseUrl)}\n`})
    },
  }
}
