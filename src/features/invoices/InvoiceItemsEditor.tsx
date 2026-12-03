import { useFieldArray, type UseFormReturn } from 'react-hook-form'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Field, Select } from '@/components/Records'
import type { Product, TaxRate } from '@/types/entities'
import { decimalString } from '@/lib/money'
import { emptyLine, type InvoiceValues } from './schema'
export function InvoiceItemsEditor({
  form,
  products,
  taxes,
}: {
  form: UseFormReturn<InvoiceValues>
  products: Product[]
  taxes: TaxRate[]
}) {
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'items',
  })
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Line items</h2>
        <span className="text-xs text-muted-foreground">
          {fields.length} / 100
        </span>
      </div>
      {fields.map((field, index) => (
        <div
          key={field.id}
          className="rounded-xl border border-border bg-card p-5"
        >
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Item {index + 1}</h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={fields.length <= 1}
              onClick={() => remove(index)}
            >
              Remove
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Product">
              <Select
                value={form.watch(`items.${index}.product_id`) ?? ''}
                onChange={(e) => {
                  const p = products.find((p) => p.id === e.target.value)
                  form.setValue(`items.${index}.product_id`, p?.id ?? null, {
                    shouldDirty: true,
                  })
                  if (p) {
                    form.setValue(
                      `items.${index}.description`,
                      p.description ? `${p.name} — ${p.description}` : p.name,
                      { shouldDirty: true },
                    )
                    form.setValue(`items.${index}.unit`, p.unit)
                    form.setValue(
                      `items.${index}.unit_price`,
                      decimalString(p.unit_price_minor),
                    )
                    form.setValue(`items.${index}.tax_rate_id`, p.tax_rate_id)
                  }
                }}
              >
                <option value="">Custom line</option>
                {products
                  .filter((p) => p.currency === 'BDT')
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                      {p.sku ? ` (${p.sku})` : ''}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field
              label="Description"
              error={form.formState.errors.items?.[index]?.description?.message}
            >
              <Input {...form.register(`items.${index}.description`)} />
            </Field>
            <Field
              label="Quantity"
              error={form.formState.errors.items?.[index]?.quantity?.message}
            >
              <Input
                inputMode="decimal"
                {...form.register(`items.${index}.quantity`)}
              />
            </Field>
            <Field
              label="Unit"
              error={form.formState.errors.items?.[index]?.unit?.message}
            >
              <Input {...form.register(`items.${index}.unit`)} />
            </Field>
            <Field
              label="Unit price (BDT)"
              hint="Inclusive tax: enter the tax-inclusive price."
              error={form.formState.errors.items?.[index]?.unit_price?.message}
            >
              <Input
                inputMode="decimal"
                {...form.register(`items.${index}.unit_price`)}
              />
            </Field>
            <Field label="Tax">
              <Select
                value={form.watch(`items.${index}.tax_rate_id`) ?? ''}
                onChange={(e) =>
                  form.setValue(
                    `items.${index}.tax_rate_id`,
                    e.target.value || null,
                    { shouldDirty: true },
                  )
                }
              >
                <option value="">No tax</option>
                {taxes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {decimalString(t.rate_bps)}% ·{' '}
                    {t.is_inclusive ? 'included' : 'added'}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Discount type">
              <Select {...form.register(`items.${index}.discount_type`)}>
                <option value="percent">Percentage (%)</option>
                <option value="fixed">Fixed BDT amount</option>
              </Select>
            </Field>
            <Field
              label="Discount"
              error={
                form.formState.errors.items?.[index]?.discount_value?.message
              }
            >
              <Input
                inputMode="decimal"
                {...form.register(`items.${index}.discount_value`)}
              />
            </Field>
          </div>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={() => append({ ...emptyLine })}
        disabled={fields.length >= 100}
      >
        Add line item
      </Button>
      {form.formState.errors.items?.root && (
        <p className="field-error">
          {form.formState.errors.items.root.message}
        </p>
      )}
    </section>
  )
}
