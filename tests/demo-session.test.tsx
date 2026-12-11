// @vitest-environment jsdom
import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const sessionMocks = vi.hoisted(() => ({
  listener: null as null | ((event: string, session: unknown) => void),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  getSession: vi.fn(),
  unsubscribe: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    auth: {
      signInWithPassword: sessionMocks.signInWithPassword,
      signOut: sessionMocks.signOut,
    },
  }),
  supabase: {
    auth: {
      onAuthStateChange: (listener: typeof sessionMocks.listener) => {
        sessionMocks.listener = listener
        return { data: { subscription: { unsubscribe: sessionMocks.unsubscribe } } }
      },
      getSession: sessionMocks.getSession,
    },
  },
}))

import { AuthProvider, useAuth } from '../src/features/auth/AuthProvider'

const demoSession = {
  access_token: 'demo-access-token',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 1890000000,
  refresh_token: 'demo-refresh-token',
  user: { id: '11111111-1111-4111-8111-111111111111', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' },
}

function AuthProbe() {
  const auth = useAuth()
  return (
    <>
      <button onClick={() => void auth.signInGuest('demo@example.invalid', 'configured-password')}>Start</button>
      <p>{auth.guestSessionEnded ? 'Session ended' : 'Session active'}</p>
      <p>{auth.session ? 'Signed in' : 'Signed out'}</p>
      <p>{auth.isGuestSession ? `Guest session · ${auth.guestSecondsRemaining}` : 'Not a guest'}</p>
    </>
  )
}

let queryClient: QueryClient

beforeEach(() => {
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
      clear: () => values.clear(),
    },
  })
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-10T12:00:00.000Z'))
  sessionMocks.listener = null
  sessionMocks.unsubscribe.mockReset()
  sessionMocks.getSession.mockReset().mockResolvedValue({
    data: { session: null },
    error: null,
  })
  sessionMocks.signInWithPassword.mockReset().mockImplementation(async () => {
    sessionMocks.listener?.('SIGNED_IN', demoSession)
    return { error: null }
  })
  sessionMocks.signOut.mockReset().mockImplementation(async () => {
    sessionMocks.listener?.('SIGNED_OUT', null)
    return { error: null }
  })
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  cleanup()
  queryClient.clear()
  vi.useRealTimers()
})

it('signs out the demo session at 20 minutes and exposes the ended state', async () => {
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    </QueryClientProvider>,
  )
  await act(async () => {
    await Promise.resolve()
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    await Promise.resolve()
  })

  expect(screen.getByText('Signed in')).toBeTruthy()
  expect(globalThis.sessionStorage.getItem('invoice-guest-session-expires-at')).toBe(
    String(Date.now() + 20 * 60 * 1000),
  )
  expect(screen.getByText('Guest session · 1200')).toBeTruthy()
  expect(vi.getTimerCount()).toBeGreaterThan(0)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000)
  })
  expect(screen.getByText('Guest session · 1199')).toBeTruthy()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(20 * 60 * 1000 - 2000)
  })
  expect(sessionMocks.signOut).not.toHaveBeenCalled()
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000)
  })

  expect(sessionMocks.signOut).toHaveBeenCalledWith({ scope: 'local' })
  expect(screen.getByText('Session ended')).toBeTruthy()
  expect(screen.getByText('Signed out')).toBeTruthy()
  expect(screen.getByText('Not a guest')).toBeTruthy()
  expect(globalThis.sessionStorage.getItem('invoice-guest-session-expires-at')).toBe(
    String(Date.now()),
  )
})
