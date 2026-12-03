import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { loadSettings, settingsKey } from './api'
import { SettingsForm } from './SettingsForm'
import { Button } from '@/components/ui/button'
import { LoaderCircle, SlidersHorizontal } from 'lucide-react'
export function SettingsPage() {
  const { session } = useAuth()
  const owner = session!.user.id
  const query = useQuery({
    queryKey: settingsKey(owner),
    queryFn: () => loadSettings(owner),
    refetchOnWindowFocus: false,
  })
  return (
    <>
      <div className="mb-8 flex items-start justify-between gap-4">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[.16em] text-primary">
            Make it yours
          </p>
          <h1 className="font-display text-4xl">Business settings</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            The details that make your business, your business.
          </p>
        </div>
        <span className="hidden size-12 items-center justify-center rounded-xl border border-border bg-card text-primary sm:flex">
          <SlidersHorizontal className="size-5" />
        </span>
      </div>
      <Button asChild variant="outline" className="mb-6">
        <Link to="/settings/taxes">Manage tax rates</Link>
      </Button>
      {query.isPending ? (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-border bg-card p-8 text-sm text-muted-foreground"
        >
          <LoaderCircle className="size-4 animate-spin" />
          Loading your settings…
        </div>
      ) : query.isError ? (
        <div
          role="alert"
          className="rounded-xl border border-border bg-card p-6"
        >
          <p className="mb-2 font-medium">We couldn’t load your settings.</p>
          <p className="mb-4 text-sm text-muted-foreground">
            Check your connection and make sure all four Supabase migrations
            have been run.
          </p>
          <Button onClick={() => query.refetch()}>Try again</Button>
        </div>
      ) : (
        <SettingsForm owner={owner} initial={query.data} />
      )}
    </>
  )
}
