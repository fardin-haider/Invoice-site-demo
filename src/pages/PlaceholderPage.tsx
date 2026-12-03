import { Link } from 'react-router-dom'
import { ArrowRight, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
export function PlaceholderPage({ title, icon: Icon }: { title: string; icon: LucideIcon }) {
  return <><p className="mb-2 text-[11px] font-semibold uppercase tracking-[.16em] text-primary">Your workspace</p><h1 className="font-display text-4xl">{title}</h1><div className="mt-8 grid min-h-96 place-items-center rounded-xl border border-dashed border-border bg-card p-8 text-center"><div className="max-w-sm"><span className="mx-auto mb-6 grid size-14 place-items-center rounded-2xl bg-primary/8 text-primary"><Icon className="size-6" /></span><h2 className="font-display text-2xl">Room for what’s next.</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">{title} will be available in a future phase. For now, make yourself at home and set up your business details.</p><Button asChild variant="outline" className="mt-6"><Link to="/settings">Go to settings<ArrowRight /></Link></Button></div></div></>
}
