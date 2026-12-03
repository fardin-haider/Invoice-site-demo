// Only exact, audited messages may cross the privileged database boundary.
const safeMessages = new Set([
  'Save business settings first', 'Choose an active client',
  'Only your active drafts can be saved or issued',
  'Invoice changed in another tab; reload before saving',
  'Product unavailable', 'Tax rate changed; reload and try again',
  'Issued invoice not found',
  'Net paid must be zero before voiding, deleting, or reverting an invoice',
  'A selected tax rate is unavailable. Reload and try again.',
  'A tax rate changed since the preview. Reload and try again.',
  'Amount is outside the supported range.',
  'Discount cannot exceed the line amount.',
  'Quantity must be positive with up to 3 decimal places.',
  'Percentage must be between 0 and 100.',
  'Use a nonnegative decimal with up to 2 decimal places.',
  'Use a nonnegative decimal with up to 3 decimal places.',
])
export function safeInvoiceError(message: unknown) {
  return typeof message === 'string' && safeMessages.has(message) ? message : null
}
