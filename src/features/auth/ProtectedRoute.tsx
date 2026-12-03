import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'
export function ProtectedRoute() {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return <div className="grid min-h-screen place-items-center text-muted-foreground" role="status">Opening your workspace…</div>
  return session ? <Outlet /> : <Navigate to="/login" state={{ from: location.pathname }} replace />
}
