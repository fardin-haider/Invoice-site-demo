import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Field, Select, FormActions } from '@/components/Records'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { decimalString } from '@/lib/money'
import type { Product, TaxRate } from '@/types/entities'
import { productSchema, type ProductValues } from './schema'
export function ProductForm({
  initial,
  taxes,
  busy,
  onSave,
  onCancel,
}: {
  initial?: Product
  taxes: TaxRate[]
  busy: boolean
  onSave: (v: ProductValues) => void
  onCancel: () => void
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ProductValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: initial?.name ?? '',
      sku: initial?.sku ?? '',
      description: initial?.description ?? '',
      unit: initial?.unit ?? 'piece',
      price: decimalString(initial?.unit_price_minor ?? 0),
      tax_rate_id: initial?.tax_rate_id ?? '',
    },
  })
  return (
    <form
      onSubmit={handleSubmit(onSave)}
      noValidate
      className="mb-6 grid gap-5 rounded-xl border border-border bg-card p-6 sm:grid-cols-2"
    >
      <h2 className="text-lg font-semibold sm:col-span-2">
        {initial ? 'Edit product' : 'New product'}
      </h2>
      {(['name', 'sku', 'unit', 'price'] as const).map((n) => (
        <Field
          key={n}
          label={
            n === 'price'
              ? 'Price (BDT)'
              : n === 'sku'
                ? 'SKU'
                : n.charAt(0).toUpperCase() + n.slice(1)
          }
          error={errors[n]?.message}
        >
          <Input
            {...register(n)}
            inputMode={n === 'price' ? 'decimal' : undefined}
          />
        </Field>
      ))}
      <Field label="Description">
        <Textarea {...register('description')} />
      </Field>
      <Field label="Default tax rate">
        <Select {...register('tax_rate_id')}>
          <option value="">No tax</option>
          {taxes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} · {decimalString(t.rate_bps)}%{' '}
              {t.is_inclusive ? 'inclusive' : 'exclusive'}
            </option>
          ))}
        </Select>
      </Field>
      <FormActions busy={busy} onCancel={onCancel} />
    </form>
  )
}
