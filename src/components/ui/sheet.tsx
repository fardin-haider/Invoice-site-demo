import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
export function Sheet({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal>
    <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" />
    <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-72 overflow-y-auto bg-sidebar p-5 text-sidebar-foreground shadow-xl">
      <Dialog.Title className="sr-only">Main navigation</Dialog.Title>
      <Dialog.Description className="sr-only">Navigate your business workspace.</Dialog.Description>
      <Dialog.Close className="absolute top-5 right-4 rounded-md p-2 hover:bg-white/10 focus-visible:outline-2" aria-label="Close navigation"><X className="size-5" /></Dialog.Close>
      {children}
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>
}
