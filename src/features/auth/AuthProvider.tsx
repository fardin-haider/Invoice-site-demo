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
const AuthContext = createContext<{
  session: Session | null
  loading: boolean
  signOut: () => Promise<void>
}>({ session: null, loading: true, signOut: async () => {} })
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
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
  async function signOut() {
    const { error } = await getSupabase().auth.signOut({ scope: 'local' })
    if (error) throw error
    queryClient.clear()
    setSession(null)
  }
  return (
    <AuthContext.Provider value={{ session, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}
export const useAuth = () => useContext(AuthContext)
