import { expect, it } from 'vitest'
import { readDemoConfig } from '../scripts/demo-data.mjs'

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url')
const projectRef = 'a'.repeat(20)
const ownerId = '123e4567-e89b-42d3-a456-426614174000'
const config = () => ({
  DEMO_PROJECT_REF: projectRef,
  DEMO_RESET_CONFIRM: projectRef,
  SUPABASE_URL: `https://${projectRef}.supabase.co`,
  VITE_SUPABASE_ANON_KEY: `header.${encode({ role: 'anon' })}.signature`,
  SUPABASE_SERVICE_ROLE_KEY: `header.${encode({ role: 'service_role' })}.signature`,
  DEMO_OWNER_ID: ownerId,
  DEMO_OWNER_EMAIL: 'owner@example.invalid',
  DEMO_OWNER_PASSWORD: 'demo-only-password',
})

it('accepts only explicitly confirmed demo project credentials from the environment', () => {
  expect(readDemoConfig(config())).toMatchObject({
    url: `https://${projectRef}.supabase.co`,
    ownerId,
    ownerEmail: 'owner@example.invalid',
  })
})

it('refuses to reset if the project URL or typed project confirmation differs', () => {
  expect(() =>
    readDemoConfig({ ...config(), SUPABASE_URL: 'https://production.supabase.co' }),
  ).toThrow(/SUPABASE_URL/)
  expect(() =>
    readDemoConfig({ ...config(), DEMO_RESET_CONFIRM: 'another-project' }),
  ).toThrow(/DEMO_RESET_CONFIRM/)
})

it('rejects missing credentials, a non-public browser key, or a non-service key', () => {
  const missing = config()
  delete missing.SUPABASE_SERVICE_ROLE_KEY
  expect(() => readDemoConfig(missing)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/)
  expect(() =>
    readDemoConfig({ ...config(), VITE_SUPABASE_ANON_KEY: 'not-a-public-key' }),
  ).toThrow(/publishable\/anon/)
  expect(() =>
    readDemoConfig({ ...config(), SUPABASE_SERVICE_ROLE_KEY: 'not-a-service-key' }),
  ).toThrow(/server-only service key/)
})
