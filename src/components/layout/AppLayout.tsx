import { BusinessBrand } from './BusinessBrand'
import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Menu, LogOut, ChevronRight } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { MobileNavigation } from './MobileNavigation'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/AuthProvider'
import { GuestSessionBadge } from '@/components/GuestSessionBadge'
export function AppLayout() {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const { session, signOut, isGuestSession, guestSecondsRemaining, guestSessionError } = useAuth()
  const location = useLocation()
  const title = location.pathname.split('/')[1] || 'settings'
  return <div className="min-h-screen"><a className="sr-only fixed left-4 top-4 z-60 rounded bg-card p-3 focus:not-sr-only" href="#main">Skip to content</a>
    <aside className="fixed inset-y-0 left-0 hidden w-60 overflow-y-auto bg-sidebar p-5 py-8 text-sidebar-foreground lg:block"><Sidebar /></aside>
    <MobileNavigation open={open} onOpenChange={setOpen} />
    <div className="lg:pl-60"><header className="flex h-20 items-center justify-between border-b border-border bg-card/60 px-5 sm:px-10"><div className="flex min-w-0 flex-1 items-center gap-3 pr-3"><Button type="button" variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={() => setOpen(true)}><Menu /></Button><BusinessBrand /><ChevronRight className="hidden size-3 text-muted-foreground sm:block" /><span className="hidden text-sm font-medium capitalize md:inline">{title}</span></div><div className="flex items-center gap-2 sm:gap-4"><ThemeToggle />{isGuestSession && <GuestSessionBadge secondsRemaining={guestSecondsRemaining} />}<div className="h-7 w-px bg-border" /><div className="hidden text-right sm:block"><p className="text-xs font-medium">{isGuestSession ? 'Guest' : 'Business owner'}</p>{!isGuestSession && <p className="max-w-44 truncate text-[11px] text-muted-foreground">{session?.user.email}</p>}</div><span aria-hidden="true" className="grid size-9 place-items-center rounded-full border border-primary/10 bg-primary/10 text-xs font-semibold text-primary">{isGuestSession ? 'G' : session?.user.email?.slice(0, 2).toUpperCase()}</span><Button variant="ghost" size="icon" aria-label="Sign out" disabled={signingOut} onClick={async () => { setSigningOut(true); setError(''); try { await signOut() } catch { setError('Could not sign out. Please try again.') } finally { setSigningOut(false) } }}><LogOut /></Button></div></header>
    {(error || guestSessionError) && <p role="alert" className="px-6 py-3 text-sm text-destructive">{error || guestSessionError}</p>}<main id="main" className="mx-auto max-w-6xl px-5 py-8 sm:px-10 sm:py-10"><Outlet /></main></div>
  </div>
}
