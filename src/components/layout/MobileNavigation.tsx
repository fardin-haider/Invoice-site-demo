import { Sheet } from '@/components/ui/sheet'
import { Sidebar } from './Sidebar'
export function MobileNavigation({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Sheet open={open} onOpenChange={onOpenChange}><Sidebar onNavigate={() => onOpenChange(false)} /></Sheet>
}
