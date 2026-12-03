import { useQuery } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthProvider'
import { loadSettings, logoUrl, settingsKey } from '@/features/settings/api'
import { APP_NAME } from '@/lib/app'

// Only mounted inside the authenticated layout. Login never requests Settings.
export function BusinessBrand() {
  const owner = useAuth().session!.user.id
  const settings = useQuery({ queryKey: settingsKey(owner), queryFn: () => loadSettings(owner) })
  const path = settings.data?.logo_path
  const logo = useQuery({
    queryKey: ['business-brand-logo', owner, path],
    queryFn: () => logoUrl(path!),
    enabled: Boolean(path),
    staleTime: 2400000,
    refetchInterval: 2400000,
  })
  return <span className="flex min-w-0 items-center gap-3">
    {logo.data ? <img src={logo.data} alt="Business logo" className="size-9 shrink-0 rounded object-contain" /> : <FileText className="size-7 shrink-0" aria-hidden="true" />}
    <span className="min-w-0 line-clamp-2 break-words text-base font-semibold leading-tight">{settings.data?.business_name?.trim() || APP_NAME}</span>
  </span>
}
