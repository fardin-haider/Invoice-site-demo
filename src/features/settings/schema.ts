import { z } from '../../lib/validation'
// Exactly one sequence token; optional year tokens; no unsupported braces.
export const invoicePattern =
  /^[A-Za-z0-9/_-]*(?:\{YYYY\}[A-Za-z0-9/_-]*)*\{SEQ:[1-9]\}[A-Za-z0-9/_-]*(?:\{YYYY\}[A-Za-z0-9/_-]*)*$/
export const currencies = [
  'BDT',
  'USD',
  'EUR',
  'GBP',
  'INR',
  'AED',
  'SAR',
  'JPY',
  'KWD',
] as const
const color = (fallback: string) =>
  z
    .string()
    .trim()
    .transform((value) => value || fallback)
    .pipe(
      z
        .string()
        .regex(
          /^#[0-9A-Fa-f]{6}$/,
          'Use a six-digit hex color, such as #225b49.',
        ),
    )
export const SETTINGS_TEXT_LIMIT = 5000
const wording = (label: string) =>
  z
    .string()
    .trim()
    .max(SETTINGS_TEXT_LIMIT, `Use 5,000 characters or fewer for ${label}.`)
export const settingsSchema = z.object({
  primary_color: color('#225b49'),
  accent_color: color('#dce9c2'),
  business_name: z
    .string()
    .trim()
    .min(1, 'Enter your business name.')
    .max(160, 'Use 160 characters or fewer.'),
  address: z.string().trim().max(1000, 'Use 1,000 characters or fewer.'),
  phone: z.string().trim().max(50, 'Use 50 characters or fewer.'),
  email: z
    .string()
    .trim()
    .max(320, 'Use 320 characters or fewer.')
    .refine(
      (value) => value === '' || z.email().safeParse(value).success,
      'Enter a valid email address, or leave this blank.',
    ),
  website: z
    .string()
    .trim()
    .max(2048, 'Use 2,048 characters or fewer.')
    .refine(
      (value) =>
        value === '' ||
        (/^https?:\/\//i.test(value) && z.url().safeParse(value).success),
      'Enter a full http or https URL, or leave this blank.',
    ),
  tax_id: z.string().trim().max(80, 'Use 80 characters or fewer.'),
  logo_path: z.string().nullable(),
  default_currency: z.enum(currencies),
  invoice_number_pattern: z
    .string()
    .min(7)
    .max(80)
    .regex(
      invoicePattern,
      'Use one {SEQ:1}–{SEQ:9} token, optional {YYYY}, letters, numbers, /, _ or -.',
    ),
  default_payment_terms_days: z
    .number()
    .int()
    .min(0, 'Use 0 for due on receipt.')
    .max(3650, 'Use 3650 days or less.'),
  payment_instructions: wording('payment instructions'),
  default_notes: wording('default invoice notes'),
  default_terms: wording('default terms & conditions'),
})
export type SettingsValues = z.infer<typeof settingsSchema>
export const defaults: SettingsValues = {
  primary_color: '#225b49',
  accent_color: '#dce9c2',
  business_name: '',
  address: '',
  phone: '',
  email: '',
  website: '',
  tax_id: '',
  logo_path: null,
  default_currency: 'BDT',
  invoice_number_pattern: 'INV-{YYYY}-{SEQ:5}',
  default_payment_terms_days: 30,
  payment_instructions: '',
  default_notes: '',
  default_terms: '',
}
// Keep only form fields and replace missing/null legacy optional values before
// registering inputs. Native color inputs otherwise display black for an empty
// value while React Hook Form still validates the hidden empty string.
export function settingsFormValues(
  initial: Partial<Record<keyof SettingsValues, string | number | null>> | null,
): SettingsValues {
  const values = Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => [
      key,
      initial?.[key as keyof SettingsValues] ?? fallback,
    ]),
  ) as SettingsValues
  values.primary_color = values.primary_color.trim() || defaults.primary_color
  values.accent_color = values.accent_color.trim() || defaults.accent_color
  return values
}
export function previewNumber(pattern: string) {
  const year = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
  }).format(new Date())
  return pattern
    .replaceAll('{YYYY}', year)
    .replace(/\{SEQ:([1-9])\}/, (_, width: string) =>
      '1'.padStart(Number(width), '0'),
    )
}
