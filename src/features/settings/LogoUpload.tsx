import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ImagePlus, LoaderCircle, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { logoUrl, uploadLogo } from './api'
export function LogoUpload({ owner, path, disabled, onChange, onBusy }: { owner: string; path: string | null; disabled: boolean; onChange: (path: string | null) => void; onBusy: (busy: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const preview = useQuery({ queryKey: ['logo', owner, path], queryFn: () => logoUrl(path!), enabled: !!path, staleTime: 45 * 60 * 1000, refetchInterval: 45 * 60 * 1000 })
  return <div><div className="flex flex-wrap items-center gap-5"><div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-input bg-muted/50">{path && preview.data ? <img src={preview.data} alt="Business logo" className="h-full w-full object-contain p-2" /> : <ImagePlus className="size-6 text-muted-foreground/60" />}</div><div><p className="mb-2 text-sm font-medium">Business logo</p><div className="flex items-center gap-2"><Button type="button" size="sm" variant="outline" disabled={busy || disabled} onClick={() => input.current?.click()}>{busy ? <LoaderCircle className="animate-spin" /> : <Upload />} {busy ? 'Uploading…' : 'Upload logo'}</Button>{path && <Button type="button" variant="ghost" size="sm" disabled={busy || disabled} onClick={() => onChange(null)}>Remove</Button>}</div><p className="mt-2 text-xs text-muted-foreground">PNG, JPG or WebP. Up to 2 MB.</p></div></div><input ref={input} className="sr-only" tabIndex={-1} aria-label="Choose business logo" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || disabled} onChange={async e => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return
    setError(''); setBusy(true); onBusy(true)
    try { onChange(await uploadLogo(owner, file)) } catch (err) { setError(err instanceof Error ? err.message : 'Upload failed. Please try again.') } finally { setBusy(false); onBusy(false) }
  }} />{error && <p role="alert" className="field-error">{error}</p>}{preview.isError && <p role="alert" className="field-error">Could not load the logo preview. Try again after checking your connection.</p>}</div>
}
