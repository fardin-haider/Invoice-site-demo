import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { getSupabase, supabase } from '@/lib/supabase'
const GUEST_EXPIRY_KEY = 'invoice-guest-session-expires-at'
const GUEST_SESSION_MS = 20 * 60 * 1000

function storedGuestExpiry() {
  try {
    const stored = sessionStorage.getItem(GUEST_EXPIRY_KEY)
    if (stored === null) return null
    const value = Number(stored)
    return Number.isSafeInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function storeGuestExpiry(value: number) {
  sessionStorage.setItem(GUEST_EXPIRY_KEY, String(value))
}

function clearStoredGuestExpiry() {
  try {
    sessionStorage.removeItem(GUEST_EXPIRY_KEY)
  } catch {
    // The session has still been signed out.
  }
}

function secondsRemaining(expiresAt: number | null) {
  return expiresAt === null
    ? 0
    : Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000))
}

const AuthContext = createContext<{
  session: Session | null
  loading: boolean
  signOut: () => Promise<void>
  signInGuest: (email: string, password: string) => Promise<void>
  clearGuestSession: () => void
  isGuestSession: boolean
  guestSessionEnded: boolean
  guestSessionError: string
  guestSecondsRemaining: number
}>({
  session: null,
  loading: true,
  signOut: async () => {},
  signInGuest: async () => {},
  clearGuestSession: () => {},
  isGuestSession: false,
  guestSessionEnded: false,
  guestSessionError: '',
  guestSecondsRemaining: 0,
})
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [guestExpiresAt, setGuestExpiresAt] = useState<number | null>(() =>
    storedGuestExpiry(),
  )
  const [guestSecondsRemaining, setGuestSecondsRemaining] = useState(() =>
    secondsRemaining(storedGuestExpiry()),
  )
  const [guestSessionEnded, setGuestSessionEnded] = useState(
    () => guestExpiresAt !== null && guestExpiresAt <= Date.now(),
  )
  const [guestSessionError, setGuestSessionError] = useState('')
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }
    let active = true
    let authEventReceived = false
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      authEventReceived = true
      if (active) {
        setSession(next)
        setLoading(false)
        if (!next && _event === 'SIGNED_OUT') {
          const expiresAt = storedGuestExpiry()
          if (expiresAt !== null && expiresAt <= Date.now()) {
            setGuestSessionEnded(true)
            setGuestSecondsRemaining(0)
          }
        }
        if (!next && _event === 'SIGNED_OUT')
          queryClient.removeQueries({
            predicate: (query) => query.queryKey[0] !== 'public-invoice',
          })
      }
    })
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (active && !authEventReceived) {
          setSession(error ? null : data.session)
          setLoading(false)
        }
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [queryClient])

  useEffect(() => {
    if (!session || guestExpiresAt === null) return
    let active = true
    let timeout: ReturnType<typeof setTimeout>
    const interval = setInterval(
      () => setGuestSecondsRemaining(secondsRemaining(guestExpiresAt)),
      1000,
    )

    async function expireGuestSession() {
      try {
        const { error } = await getSupabase().auth.signOut({ scope: 'local' })
        if (error) throw error
        if (!active) return
        queryClient.clear()
        setGuestSecondsRemaining(0)
        setGuestSessionEnded(true)
        setGuestSessionError('')
      } catch {
        if (!active) return
        setGuestSessionError(
          'The guest session could not end automatically. Please sign out.',
        )
        timeout = setTimeout(() => void expireGuestSession(), 30_000)
      }
    }

    timeout = setTimeout(
      () => void expireGuestSession(),
      Math.max(0, guestExpiresAt - Date.now()),
    )
    return () => {
      active = false
      clearTimeout(timeout)
      clearInterval(interval)
    }
  }, [guestExpiresAt, queryClient, session])

  async function signInGuest(email: string, password: string) {
    const expiresAt = Date.now() + GUEST_SESSION_MS
    try {
      storeGuestExpiry(expiresAt)
    } catch {
      throw new Error(
        'Timed guest access requires session storage. Enable it and try again.',
      )
    }
    setGuestExpiresAt(expiresAt)
    setGuestSecondsRemaining(secondsRemaining(expiresAt))
    setGuestSessionEnded(false)
    setGuestSessionError('')
    try {
      const { error } = await getSupabase().auth.signInWithPassword({
        email,
        password,
      })
      if (error) throw error
    } catch (error) {
      clearStoredGuestExpiry()
      setGuestExpiresAt(null)
      setGuestSecondsRemaining(0)
      throw error
    }
  }

  function clearGuestSession() {
    clearStoredGuestExpiry()
    setGuestExpiresAt(null)
    setGuestSecondsRemaining(0)
    setGuestSessionEnded(false)
    setGuestSessionError('')
  }

  async function signOut() {
    const { error } = await getSupabase().auth.signOut({ scope: 'local' })
    if (error) throw error
    clearGuestSession()
    queryClient.clear()
    setSession(null)
  }
  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        signOut,
        signInGuest,
        clearGuestSession,
        isGuestSession: Boolean(session && guestExpiresAt !== null),
        guestSessionEnded,
        guestSessionError,
        guestSecondsRemaining,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
export const useAuth = () => useContext(AuthContext)
