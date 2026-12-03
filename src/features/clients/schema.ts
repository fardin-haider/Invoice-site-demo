import { z } from '../../lib/validation'
export const clientSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(160),
  email: z.union([z.literal(''), z.email('Enter a valid email.')]),
  phone: z.string().trim().max(50),
  address: z.string().trim().max(1000),
  notes: z.string().trim().max(5000),
})
export type ClientValues = z.infer<typeof clientSchema>
