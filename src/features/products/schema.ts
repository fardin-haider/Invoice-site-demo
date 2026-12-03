import { z } from '../../lib/validation'
import { parseMoney } from '@/lib/money'
export const productSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(160),
  sku: z.string().trim().max(80),
  description: z.string().trim().max(2000),
  unit: z.string().trim().min(1).max(40),
  price: z.string().refine((s) => {
    try {
      parseMoney(s)
      return true
    } catch {
      return false
    }
  }, 'Enter a BDT amount with up to 2 decimal places.'),
  tax_rate_id: z.union([z.literal(''), z.uuid()]),
})
export type ProductValues = z.infer<typeof productSchema>
