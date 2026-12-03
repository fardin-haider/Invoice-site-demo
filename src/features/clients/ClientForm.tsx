import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Field, FormActions } from '@/components/Records'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { Client } from '@/types/entities'
import { clientSchema, type ClientValues } from './schema'
export function ClientForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial?: Client
  busy: boolean
  onSave: (v: ClientValues) => void
  onCancel: () => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ClientValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: {
      name: initial?.name ?? '',
      email: initial?.email ?? '',
      phone: initial?.phone ?? '',
      address: initial?.address ?? '',
      notes: initial?.notes ?? '',
    },
  })
  return (
    <form
      onSubmit={handleSubmit(onSave)}
      className="mb-6 grid gap-5 rounded-xl border border-border bg-card p-6 sm:grid-cols-2"
      noValidate
    >
      <h2 className="text-lg font-semibold sm:col-span-2">
        {initial ? 'Edit client' : 'New client'}
      </h2>
      {(['name', 'email', 'phone'] as const).map((n) => (
        <Field
          key={n}
          label={n.charAt(0).toUpperCase() + n.slice(1)}
          error={errors[n]?.message}
        >
          <Input
            {...register(n)}
            type={n === 'email' ? 'email' : n === 'phone' ? 'tel' : 'text'}
            aria-invalid={!!errors[n]}
          />
        </Field>
      ))}
      {(['address', 'notes'] as const).map((n) => (
        <Field
          key={n}
          label={n.charAt(0).toUpperCase() + n.slice(1)}
          error={errors[n]?.message}
        >
          <Textarea {...register(n)} />
        </Field>
      ))}
      <FormActions busy={busy} onCancel={onCancel} />
    </form>
  )
}
