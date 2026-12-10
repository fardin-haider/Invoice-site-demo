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
const DEMO_EXPIRY_KEY = 'invoice-demo-session-expires-at'
const DEMO_SESSION_MS = 20 * 60 * 1000

function storedDemoExpiry() {
  try {
    const value = Number(localStorage.getItem(DEMO_EXPIRY_KEY))
    return Number.isSafeInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function clearStoredDemoExpiry() {
  try {
    localStorage.removeItem(DEMO_EXPIRY_KEY)
  } catch {
    // The local session has still been signed out.
  }
}

const AuthContext = createContext<{
  session: Session | null
  loading: boolean
  signOut: () => Promise<void>
  signInDemo: (email: string, password: string) => Promise<void>
  demoSessionEnded: boolean
  demoSessionError: string
}>({
  session: null,
  loading: true,
  signOut: async () => {},
  signInDemo: async () => {},
  demoSessionEnded: false,
  demoSessionError: '',
})
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [demoExpiresAt, setDemoExpiresAt] = useState<number | null>(() =>
    storedDemoExpiry(),
  )
  const [demoSessionEnded, setDemoSessionEnded] = useState(false)
  const [demoSessionError, setDemoSessionError] = useState('')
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
    if (!session || demoExpiresAt === null) return
    let active = true
    let timeout: ReturnType<typeof setTimeout>

    async function expireDemoSession() {
      const remaining = demoExpiresAt! - Date.now()
      if (remaining > 0) {
        timeout = setTimeout(() => void expireDemoSession(), remaining)
        return
      }
      try {
        const { error } = await getSupabase().auth.signOut({ scope: 'local' })
        if (error) throw error
        clearStoredDemoExpiry()
        if (!active) return
        queryClient.clear()
        setDemoExpiresAt(null)
        setDemoSessionEnded(true)
        setDemoSessionError('')
        setSession(null)
      } catch {
        if (!active) return
        setDemoSessionError(
          'The demo session could not end automatically. Please sign out.',
        )
        timeout = setTimeout(() => void expireDemoSession(), 30_000)
      }
    }

    timeout = setTimeout(
      () => void expireDemoSession(),
      Math.max(0, demoExpiresAt - Date.now()),
    )
    return () => {
      active = false
      clearTimeout(timeout)
    }
  }, [demoExpiresAt, queryClient, session])

  async function signInDemo(email: string, password: string) {
    setDemoSessionError('')
    setDemoSessionEnded(false)
    const { error } = await getSupabase().auth.signInWithPassword({
      email,
      password,
    })
    if (error) throw error
    const expiresAt = Date.now() + DEMO_SESSION_MS
    try {
      localStorage.setItem(DEMO_EXPIRY_KEY, String(expiresAt))
    } catch {
      const { error: signOutError } = await getSupabase().auth.signOut({
        scope: 'local',
      })
      if (signOutError)
        throw new Error(
          'Timed demo access could not be started or safely closed. Sign out manually.',
        )
      throw new Error(
        'Timed demo access requires browser storage. Enable it and try again.',
      )
    }
    setDemoExpiresAt(expiresAt)
  }

  async function signOut() {
    const { error } = await getSupabase().auth.signOut({ scope: 'local' })
    if (error) throw error
    clearStoredDemoExpiry()
    setDemoExpiresAt(null)
    setDemoSessionEnded(false)
    setDemoSessionError('')
    queryClient.clear()
    setSession(null)
  }
  return (
    <AuthContext.Provider
      value={{
        session,
        loading,
        signOut,
        signInDemo,
        demoSessionEnded,
        demoSessionError,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
export const useAuth = () => useContext(AuthContext)
