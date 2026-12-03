import { APP_NAME } from './src/lib/app'
import { defineConfig, loadEnv } from 'vite'
import { browserSupabaseOnly, publicBuildConfig } from './build/browser-security'
import { securityHeaders } from './build/security-headers'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode }) => {
  const config = publicBuildConfig(loadEnv(mode, process.cwd(), 'VITE_'))
  return {
  envPrefix: [],
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(config.url),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(config.key),
  },
  plugins: [securityHeaders(config.url), browserSupabaseOnly(), react(), tailwindcss(), { name: 'app-name', transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME) }],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          supabase: ['@supabase/supabase-js'],
          forms: ['react-hook-form', '@hookform/resolvers/zod', 'zod'],
        },
      },
    },
  },
}
})
