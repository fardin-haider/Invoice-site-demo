import { z } from '../../lib/validation'
import { parsePercent } from '@/lib/money'
export const taxSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(160),
  percentage: z.string().refine((s) => {
    try {
      parsePercent(s)
      return true
    } catch {
      return false
    }
  }, 'Enter a percentage between 0 and 100, with up to 2 decimals.'),
  is_inclusive: z.boolean(),
})
export type TaxValues = z.infer<typeof taxSchema>
