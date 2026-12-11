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
    signInGuest: vi.fn(),
    clearGuestSession: vi.fn(),
    guestSessionEnded: false,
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
  demoLoginMocks.auth.guestSessionEnded = false
  demoLoginMocks.auth.signInGuest.mockReset().mockResolvedValue(undefined)
  demoLoginMocks.auth.clearGuestSession.mockReset()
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
  expect(screen.queryByRole('button', { name: 'Continue as guest' })).toBeNull()
})

it('uses the configured demo credentials and offers a restart after expiry', async () => {
  demoLoginMocks.env.demoMode = true
  demoLoginMocks.auth.guestSessionEnded = true
  renderLogin()

  expect(screen.getByText('Session ended')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Start again' }))
  await waitFor(() =>
    expect(demoLoginMocks.auth.signInGuest).toHaveBeenCalledWith(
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
    expect(demoLoginMocks.auth.signInGuest).toHaveBeenCalledWith(
      'DEMO@example.invalid',
      'typed-demo-password',
    ),
  )
  expect(demoLoginMocks.signInPassword).not.toHaveBeenCalled()
})
