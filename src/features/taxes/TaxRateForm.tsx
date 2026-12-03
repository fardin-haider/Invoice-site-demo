import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Field, FormActions } from '@/components/Records'
import { Input } from '@/components/ui/input'
import { decimalString } from '@/lib/money'
import type { TaxRate } from '@/types/entities'
import { taxSchema, type TaxValues } from './schema'
export function TaxRateForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial?: TaxRate
  busy: boolean
  onSave: (v: TaxValues) => void
  onCancel: () => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<TaxValues>({
    resolver: zodResolver(taxSchema),
    defaultValues: {
      name: initial?.name ?? '',
      percentage: decimalString(initial?.rate_bps ?? 0),
      is_inclusive: initial?.is_inclusive ?? false,
    },
  })
  return (
    <form
      onSubmit={handleSubmit(onSave)}
      noValidate
      className="mb-6 grid gap-5 rounded-xl border border-border bg-card p-6 sm:grid-cols-2"
    >
      <Field label="Tax name" error={errors.name?.message}>
        <Input {...register('name')} />
      </Field>
      <Field label="Percentage" error={errors.percentage?.message}>
        <Input inputMode="decimal" {...register('percentage')} />
      </Field>
      <label className="flex items-center gap-3 text-sm sm:col-span-2">
        <input type="checkbox" {...register('is_inclusive')} />
        Price includes this tax (otherwise tax is added)
      </label>
      <FormActions busy={busy} onCancel={onCancel} />
    </form>
  )
}
