import { z } from '../../lib/validation'
import { parseMoney, parsePercent, parseDecimal } from '../../lib/money'
const decimal = (fn: (s: string) => number) =>
  z.string().refine((s) => {
    try {
      fn(s)
      return true
    } catch {
      return false
    }
  }, 'Enter a valid decimal amount.')
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`)
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
  }, 'Choose a valid date.')
export const invoiceLineSchema = z
  .object({
    product_id: z.uuid().nullable(),
    tax_rate_id: z.uuid().nullable(),
    description: z.string().trim().min(1, 'Enter a description.').max(1000),
    unit: z.string().trim().min(1).max(40),
    quantity: decimal((s) => {
      const q = parseDecimal(s, 3)
      if (!q || q > 999999999999) throw Error()
      return q
    }),
    unit_price: decimal(parseMoney),
    discount_type: z.enum(['percent', 'fixed']),
    discount_value: z.string(),
  })
  .refine(
    (v) => {
      try {
        ;(v.discount_type === 'percent' ? parsePercent : parseMoney)(
          v.discount_value,
        )
        return true
      } catch {
        return false
      }
    },
    { message: 'Invalid discount.', path: ['discount_value'] },
  )
export const invoiceSchema = z
  .object({
    client_id: z.uuid('Choose a client.'),
    issue_date: date,
    due_date: date,
    design_key: z.enum(['clean', 'classic', 'modern']),
    notes: z.string().max(5000),
    terms: z.string().max(5000),
    items: z.array(invoiceLineSchema).min(1).max(100),
  })
  .refine((v) => v.due_date >= v.issue_date, {
    message: 'Due date cannot precede issue date.',
    path: ['due_date'],
  })
export type InvoiceValues = z.infer<typeof invoiceSchema>
export const emptyLine: InvoiceValues['items'][number] = {
  product_id: null,
  tax_rate_id: null,
  description: '',
  unit: 'piece',
  quantity: '1',
  unit_price: '0.00',
  discount_type: 'percent',
  discount_value: '0',
}
export const saveRequestSchema = z.object({
  id: z.uuid().nullable(),
  expected_updated_at: z.string().nullable(),
  expected_tax_versions: z.record(z.uuid(), z.string()),
  issue: z.boolean(),
  values: invoiceSchema,
})
