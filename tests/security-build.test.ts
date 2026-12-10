import { expect, it } from 'vitest'
import { publicBuildConfig, publicDemoConfig, browserSupabaseOnly } from '../build/browser-security'
import { bundleFindings, secretKinds, serverVariableNames } from '../scripts/security-scan.mjs'

it('rejects both secret formats and server variable names, including newly introduced names', async () => {
  const names = await serverVariableNames()
  for (const marker of ['service_role','sb_secret_', ...names, 'FUTURE_PRIVATE_KEY']) {
    expect(bundleFindings(`const leaked = "${marker}"`, [...names, 'FUTURE_PRIVATE_KEY']).length).toBeGreaterThan(0)
  }
  expect(bundleFindings('VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY', names)).toEqual([])
  const fake = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')}.testsignature`
  expect(secretKinds(fake)).toContain('service-role JWT')
  expect(secretKinds('re_' + 'x'.repeat(30))).toContain('possible Resend key')
})
it('build config accepts only public credentials and never prints rejected values', () => {
  expect(publicBuildConfig({})).toEqual({url:'',key:''})
  const url = 'https://test.supabase.co'
  expect(publicBuildConfig({VITE_SUPABASE_URL:url,VITE_SUPABASE_ANON_KEY:'sb_publishable_fixture'}).key).toBe('sb_publishable_fixture')
  for (const role of ['anon','service_role','authenticated']) {
    const key = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({role})).toString('base64url')}.fixture`
    const run = () => publicBuildConfig({VITE_SUPABASE_URL:url,VITE_SUPABASE_ANON_KEY:key})
    if (role === 'anon') expect(run().key).toBe(key)
    else { expect(run).toThrow(/publishable/); try { run() } catch (e) { expect(String(e)).not.toContain(key) } }
  }
  expect(() => publicBuildConfig({VITE_SUPABASE_URL:url,VITE_SUPABASE_ANON_KEY:'sb_secret_fixture'})).toThrow()
  expect(() => publicBuildConfig({VITE_SUPABASE_URL:'https://user:pass@test.supabase.co',VITE_SUPABASE_ANON_KEY:'sb_publishable_fixture'})).toThrow()
})
it('embeds demo credentials only when demo mode is explicitly enabled', () => {
  const values = {
    VITE_DEMO_MODE: 'true',
    VITE_DEMO_EMAIL: 'tester@example.invalid',
    VITE_DEMO_PASSWORD: ' demo password ',
  }
  expect(publicDemoConfig(values)).toEqual({
    enabled: true,
    email: 'tester@example.invalid',
    password: ' demo password ',
  })
  expect(publicDemoConfig({ ...values, VITE_DEMO_MODE: 'false' })).toEqual({
    enabled: false,
    email: '',
    password: '',
  })
  expect(() =>
    publicDemoConfig({ VITE_DEMO_MODE: 'true', VITE_DEMO_EMAIL: '', VITE_DEMO_PASSWORD: '' }),
  ).toThrow(/demo email and password/)
})
it('browser SDK adapter removes server-key recognition and fails on unexpected SDK changes', () => {
  const transform = browserSupabaseOnly().transform as Function
  const source = 'const isNewApiKey = (key) => key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");'
  const result = transform(source, '/node_modules/@supabase/supabase-js/dist/index.mjs')
  expect(result.code).not.toContain('sb_secret_')
  expect(result.code).toContain('sb_publishable_')
  expect(() => transform('changed', '/node_modules/@supabase/supabase-js/dist/index.mjs')).toThrow(/review/)
  expect(transform(source, '/netlify/functions/server.ts')).toBeUndefined()
})

it('the executable build gate rejects both leaked markers and copied environment files', async () => {
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { spawnSync } = await import('node:child_process')
  const dir = await mkdtemp(join(tmpdir(), 'invoice-bundle-security-'))
  try {
    await writeFile(join(dir,'app.js'),'const value = "service_role";')
    expect(spawnSync(process.execPath,['scripts/security-scan.mjs',dir],{encoding:'utf8'}).status).toBe(1)
    await writeFile(join(dir,'app.js'),'console.log("public app")')
    await writeFile(join(dir,'.env'),'UNRELATED_CONFIG=example')
    expect(spawnSync(process.execPath,['scripts/security-scan.mjs',dir],{encoding:'utf8'}).status).toBe(1)
    await rm(join(dir,'.env'))
    expect(spawnSync(process.execPath,['scripts/security-scan.mjs',dir],{encoding:'utf8'}).status).toBe(0)
  } finally { await rm(dir,{recursive:true,force:true}) }
})
