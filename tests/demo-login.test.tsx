// @vitest-environment jsdom
import React from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const demoLoginMocks = vi.hoisted(() => ({
  env: {
    configured: true,
    demoMode: false,
    demoEmail: 'demo@example.invalid',
    demoPassword: 'from-build-environment',
  },
  auth: {
    session: null,
    loading: false,
    signInDemo: vi.fn(),
    demoSessionEnded: false,
  },
  signInPassword: vi.fn(),
}))

vi.mock('@/lib/env', () => ({ env: demoLoginMocks.env }))
vi.mock('../src/features/auth/AuthProvider', () => ({
  useAuth: () => demoLoginMocks.auth,
}))
vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    auth: { signInWithPassword: demoLoginMocks.signInPassword },
  }),
}))

import { LoginPage } from '../src/features/auth/LoginPage'

beforeEach(() => {
  demoLoginMocks.env.demoMode = false
  demoLoginMocks.auth.session = null
  demoLoginMocks.auth.loading = false
  demoLoginMocks.auth.demoSessionEnded = false
  demoLoginMocks.auth.signInDemo.mockReset().mockResolvedValue(undefined)
  demoLoginMocks.signInPassword.mockReset().mockResolvedValue({ error: null })
})

afterEach(cleanup)

function renderLogin() {
  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  )
}

it('does not render a demo entry point when demo mode is off', () => {
  renderLogin()
  expect(screen.queryByRole('button', { name: 'Try the demo' })).toBeNull()
})

it('uses the configured demo credentials and offers a restart after expiry', async () => {
  demoLoginMocks.env.demoMode = true
  demoLoginMocks.auth.demoSessionEnded = true
  renderLogin()

  expect(screen.getByText('Demo session ended')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Start demo again' }))
  await waitFor(() =>
    expect(demoLoginMocks.auth.signInDemo).toHaveBeenCalledWith(
      'demo@example.invalid',
      'from-build-environment',
    ),
  )
})

it('routes manual sign-in through the timed flow for the configured demo account', async () => {
  demoLoginMocks.env.demoMode = true
  renderLogin()
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: 'DEMO@example.invalid' },
  })
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'typed-demo-password' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  await waitFor(() =>
    expect(demoLoginMocks.auth.signInDemo).toHaveBeenCalledWith(
      'DEMO@example.invalid',
      'typed-demo-password',
    ),
  )
  expect(demoLoginMocks.signInPassword).not.toHaveBeenCalled()
})
