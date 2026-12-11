import { APP_NAME } from '@/lib/app'
import { useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, Check, Eye, EyeOff, FileText, LockKeyhole, LoaderCircle } from 'lucide-react'
import { useAuth } from './AuthProvider'
import { loginSchema, type LoginValues } from './schema'
import { getSupabase } from '@/lib/supabase'
import { env } from '@/lib/env'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ThemeToggle } from '@/components/ThemeToggle'
export function LoginPage() {
  const { session, loading, signInGuest, clearGuestSession, guestSessionEnded } = useAuth()
  const location = useLocation()
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [guestSubmitting, setGuestSubmitting] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) })
  const from = location.state?.from
  const destination = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && from !== '/login' ? from : '/settings'
  if (!loading && session) return <Navigate to={destination} replace />
  const submit = handleSubmit(async values => {
    setError('')
    try {
      if (env.demoMode && values.email.toLowerCase() === env.demoEmail.toLowerCase()) {
        await signInGuest(values.email, values.password)
        return
      }
      clearGuestSession()
      const { error } = await getSupabase().auth.signInWithPassword(values)
      if (error) setError(error.message)
    } catch { setError('Unable to connect. Check your connection and try again.') }
  })
  async function tryGuest() {
    setError('')
    setGuestSubmitting(true)
    try {
      await signInGuest(env.demoEmail, env.demoPassword)
    } catch {
      setError('Could not start a guest session. Please try again in a moment.')
    } finally {
      setGuestSubmitting(false)
    }
  }
  if (!loading && !session && env.demoMode && guestSessionEnded) return <main className="grid min-h-screen place-items-center px-6 py-12"><section className="w-full max-w-sm text-center" role="status"><span className="mx-auto mb-7 grid size-12 place-items-center rounded-2xl border border-border bg-card text-primary"><LockKeyhole className="size-5" /></span><h1 className="font-display text-4xl">Session ended</h1><p className="mt-3 mb-8 text-sm leading-6 text-muted-foreground">Your guest session has ended. Start again to continue.</p><Button className="h-12 w-full" disabled={!env.configured || !env.demoEmail || !env.demoPassword || guestSubmitting} onClick={tryGuest}>{guestSubmitting ? <LoaderCircle className="animate-spin" /> : null}{guestSubmitting ? 'Starting…' : 'Start again'}</Button></section></main>
  return <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
    <aside className="relative hidden overflow-hidden bg-sidebar px-14 py-12 text-sidebar-foreground lg:flex lg:flex-col xl:px-20">
      <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-white/10"><FileText className="size-6" /></span><span className="text-2xl font-semibold tracking-tight">{APP_NAME}</span></div>
      <div className="my-auto max-w-lg py-16"><p className="mb-6 text-xs font-semibold uppercase tracking-[.22em] text-emerald-200/80">A little clarity. Every day.</p><h1 className="font-display text-5xl leading-[1.13] xl:text-6xl">Your business,<br /><span className="text-lime-200">in order.</span></h1><p className="mt-6 max-w-sm text-base leading-7 text-emerald-50/70">A quieter place to take care of business. Set up your details and make yourself at home.</p>
      <div aria-hidden="true" className="relative mt-14 max-w-sm rotate-[-3deg] rounded-2xl border border-white/20 bg-white/10 p-6 shadow-xl">
        <div className="flex justify-between"><div className="space-y-2"><div className="h-2 w-20 rounded bg-white/60" /><div className="h-2 w-32 rounded bg-white/20" /></div><FileText className="text-lime-200" /></div><div className="my-6 h-px bg-white/15" /><div className="space-y-4">{[1,2,3].map(n => <div className="flex justify-between" key={n}><div className="h-2 w-24 rounded bg-white/25" /><div className="h-2 w-12 rounded bg-white/40" /></div>)}</div><div className="mt-6 flex items-center gap-2 text-sm text-lime-200"><Check className="size-4" /> One less thing on your mind.</div>
      </div></div><p className="text-xs text-emerald-50/50">Made for small businesses in Bangladesh.</p>
    </aside>
    <main className="relative flex flex-col px-6 py-8 sm:px-12"><div className="flex items-center justify-between lg:justify-end"><span className="flex items-center gap-2 text-xl font-semibold lg:hidden"><FileText className="text-primary" /> {APP_NAME}</span><ThemeToggle /></div><div className="mx-auto my-auto w-full max-w-sm py-16"><span className="mb-7 grid size-12 place-items-center rounded-2xl border border-border bg-card text-primary"><LockKeyhole className="size-5" /></span><h2 className="font-display text-4xl">Welcome back.</h2><p className="mt-3 mb-8 text-sm leading-6 text-muted-foreground">Sign in to your private business workspace.</p>
      {!env.configured && <div className="mb-6 rounded-lg border border-amber-400/40 bg-amber-100/40 p-4 text-sm text-foreground" role="alert"><strong>One-time setup needed</strong><p className="mt-1">Add your Supabase URL and anon key to the environment variables, then restart or rebuild. See the README for exact steps.</p></div>}
      <form onSubmit={submit} className="space-y-5" noValidate>
        <div><label className="field-label" htmlFor="email">Email address</label><Input id="email" type="email" autoComplete="username" placeholder="you@yourbusiness.com" {...register('email')} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} />{errors.email && <p id="email-error" className="field-error">{errors.email.message}</p>}</div>
        <div><label className="field-label" htmlFor="password">Password</label><div className="relative"><Input id="password" type={visible ? 'text' : 'password'} autoComplete="current-password" className="pr-12" {...register('password')} aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-error' : undefined} /><button type="button" className="absolute top-0 right-0 grid size-11 place-items-center rounded-lg text-muted-foreground" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>{errors.password && <p id="password-error" className="field-error">{errors.password.message}</p>}</div>
        {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <Button className="h-12 w-full" disabled={!env.configured || isSubmitting || loading}>{isSubmitting ? <LoaderCircle className="animate-spin" /> : null}{isSubmitting ? 'Signing in…' : 'Sign in'}{!isSubmitting && <ArrowRight />}</Button>
      </form>
      {env.demoMode && <div className="mt-5">
        <Button type="button" variant="outline" className="h-12 w-full" disabled={!env.configured || !env.demoEmail || !env.demoPassword || guestSubmitting || loading} onClick={tryGuest}>
          {guestSubmitting ? <LoaderCircle className="animate-spin" /> : null}
          {guestSubmitting ? 'Starting…' : 'Continue as guest'}
        </Button>
      </div>}
      <p className="mt-6 text-center text-xs leading-5 text-muted-foreground">This workspace is invite-only.<br />Use the owner account created in Supabase.</p>
    </div><p className="text-center text-xs text-muted-foreground">A fresh start for your business day.</p></main>
  </div>
}
