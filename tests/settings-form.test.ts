// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createClient } from '@supabase/supabase-js'
import type { Database, SettingsRow } from '../src/types/database'
import { SettingsForm } from '../src/features/settings/SettingsForm'
import {
  defaults,
  settingsFormValues,
  settingsSchema,
} from '../src/features/settings/schema'
import { loadSettings } from '../src/features/settings/api'

let client: ReturnType<typeof createClient<Database>>
vi.mock('../src/lib/supabase', () => ({ getSupabase: () => client }))
const owner = '11111111-1111-4111-8111-111111111111'
let stored: SettingsRow
let rejectSave = false
let clientNumber = 0
const requests = vi.fn<typeof fetch>()
const queries: QueryClient[] = []
beforeEach(() => {
  stored = {
    ...defaults,
    business_name: 'Test business',
    default_terms: 'Old terms',
    id: '22222222-2222-4222-8222-222222222222',
    owner_id: owner,
    created_at: '2026-10-19T00:00:00Z',
    updated_at: '2026-10-19T00:00:00Z',
    deleted_at: null,
  }
  rejectSave = false
  requests.mockReset().mockImplementation(async (_url, init) => {
    if (init?.method === 'POST') {
      if (rejectSave)
        return new Response(
          JSON.stringify({
            message: 'Permission denied while saving settings.',
            code: '42501',
          }),
          { status: 403 },
        )
      stored = { ...stored, ...JSON.parse(String(init.body)) }
    }
    return new Response(JSON.stringify(stored), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  client = createClient<Database>(
    'https://settings-test.supabase.co',
    'test-anon-key',
    {
      global: { fetch: requests },
      auth: {
        storageKey: `settings-test-${++clientNumber}`,
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  )
})
afterEach(() => {
  cleanup()
  queries.forEach((q) => q.clear())
  queries.length = 0
})
function show(initial: SettingsRow = stored) {
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  queries.push(query)
  return render(
    React.createElement(
      QueryClientProvider,
      { client: query },
      React.createElement(SettingsForm, { owner, initial }),
    ),
  )
}
const changeTerms = (value: string) =>
  fireEvent.change(screen.getByLabelText('Default terms & conditions'), {
    target: { value },
  })
const save = () =>
  userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

it('sends edited default terms with empty optional fields and reloads the saved value', async () => {
  const initial = {
    ...stored,
    email: '',
    website: '',
    tax_id: '',
    primary_color: '',
    accent_color: '',
  }
  const page = show(initial)
  const terms = 'পণ্য পাওয়ার ৩০ দিনের মধ্যে পরিশোধ করুন।'
  changeTerms(terms)
  expect(
    (screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement)
      .disabled,
  ).toBe(false)
  await save()
  await waitFor(() => expect(requests).toHaveBeenCalledTimes(1))
  const [url, init] = requests.mock.calls[0]
  expect(String(url)).toContain('/rest/v1/settings?on_conflict=owner_id')
  expect(init?.method).toBe('POST')
  expect(JSON.parse(String(init?.body))).toMatchObject({
    owner_id: owner,
    default_terms: terms,
    email: '',
    website: '',
    tax_id: '',
    primary_color: defaults.primary_color,
    accent_color: defaults.accent_color,
  })
  await screen.findByText('Your business settings have been saved.')
  page.unmount()
  show((await loadSettings(owner))!) // Fresh query and form, as after signing back in.
  expect(
    (screen.getByLabelText('Default terms & conditions') as HTMLTextAreaElement)
      .value,
  ).toBe(terms)
})

it('allows Save on an unchanged form so validation is not hidden behind dirty state', () => {
  show()
  expect(
    (screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement)
      .disabled,
  ).toBe(false)
})

it('shows every invalid field plus a save error without sending a request', async () => {
  show({
    ...stored,
    email: 'invalid',
    website: 'invalid',
    tax_id: 'x'.repeat(81),
    primary_color: 'invalid',
    accent_color: 'invalid',
  })
  changeTerms('x'.repeat(5001))
  await save()
  await screen.findByText(
    'Please correct the highlighted fields, then save again.',
  )
  for (const field of [
    'email',
    'website',
    'tax_id',
    'primary_color',
    'accent_color',
    'default_terms',
  ]) {
    expect(document.getElementById(`${field}-error`)?.textContent).toBeTruthy()
    expect(document.getElementById(field)?.getAttribute('aria-invalid')).toBe(
      'true',
    )
  }
  expect(document.getElementById('default_terms-error')?.textContent).toContain(
    '5,000',
  )
  expect(requests).not.toHaveBeenCalled()
})

it('saves the 5000-character terms limit and trims optional email/website whitespace', async () => {
  show({ ...stored, email: '   ', website: '   ', tax_id: '   ' })
  changeTerms('x'.repeat(5000))
  await save()
  await screen.findByText('Your business settings have been saved.')
  expect(stored.default_terms).toHaveLength(5000)
  expect(stored.email).toBe('')
  expect(stored.website).toBe('')
})

it('shows the server error, preserves unsaved terms and supports retry', async () => {
  show()
  rejectSave = true
  changeTerms('New terms for retry')
  await save()
  await screen.findByText('Permission denied while saving settings.')
  expect(stored.default_terms).toBe('Old terms')
  expect(
    (screen.getByLabelText('Default terms & conditions') as HTMLTextAreaElement)
      .value,
  ).toBe('New terms for retry')
  rejectSave = false
  await save()
  await screen.findByText('Your business settings have been saved.')
  expect(stored.default_terms).toBe('New terms for retry')
})

it('normalizes missing or null optional fields without discarding the existing terms', () => {
  const values = settingsFormValues({
    business_name: 'Legacy business',
    default_terms: 'Keep these terms',
    email: null,
    website: null,
    tax_id: null,
    primary_color: null,
    accent_color: null,
  })
  expect(settingsSchema.parse(values)).toMatchObject({
    email: '',
    website: '',
    tax_id: '',
    primary_color: defaults.primary_color,
    accent_color: defaults.accent_color,
    default_terms: 'Keep these terms',
  })
})

it('shows errors beside every other invalid Settings field', async () => {
  show({
    ...stored,
    business_name: '',
    address: 'x'.repeat(1001),
    phone: 'x'.repeat(51),
    invoice_number_pattern: 'invalid',
    default_currency: 'ZZZ',
    default_payment_terms_days: -1,
    payment_instructions: 'x'.repeat(5001),
    default_notes: 'x'.repeat(5001),
  })
  await save()
  await screen.findByText(
    'Please correct the highlighted fields, then save again.',
  )
  for (const field of [
    'business_name',
    'address',
    'phone',
    'invoice_number_pattern',
    'default_currency',
    'default_payment_terms_days',
    'payment_instructions',
    'default_notes',
  ]) {
    expect(
      document.getElementById(`${field}-error`)?.textContent,
      field,
    ).toBeTruthy()
    expect(
      document.getElementById(field)?.getAttribute('aria-invalid'),
      field,
    ).toBe('true')
  }
  expect(requests).not.toHaveBeenCalled()
})
