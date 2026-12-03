import { it, expect } from 'vitest'
import {
  validateReceipt,
  expenseValues,
  RECEIPT_MAX_BYTES,
  RECEIPT_URL_SECONDS,
} from '../src/features/expenses/api'
function file(type: string, data: string | number[], size?: number) {
  const blob = new Blob(
    [typeof data === 'string' ? data : new Uint8Array(data)],
    { type },
  )
  return { type, size: size ?? blob.size, slice: blob.slice.bind(blob) }
}
it('allows image/PDF signatures only; rejects empty, oversized, SVG and disguised files', async () => {
  await expect(
    validateReceipt(file('application/pdf', '%PDF-1.7')),
  ).resolves.toBeUndefined()
  await expect(
    validateReceipt(file('image/png', [137, 80, 78, 71, 13, 10, 26, 10])),
  ).resolves.toBeUndefined()
  await expect(
    validateReceipt(file('image/jpeg', [255, 216, 255, 224])),
  ).resolves.toBeUndefined()
  await expect(
    validateReceipt(file('image/gif', 'GIF89a123')),
  ).resolves.toBeUndefined()
  await expect(
    validateReceipt(file('image/webp', 'RIFF1234WEBP')),
  ).resolves.toBeUndefined()
  await expect(
    validateReceipt(file('application/pdf', '%PDF-1.7', RECEIPT_MAX_BYTES)),
  ).resolves.toBeUndefined()
  await expect(
    validateReceipt(file('application/pdf', '%PDF-1.7', RECEIPT_MAX_BYTES + 1)),
  ).rejects.toThrow('5 MB')
  await expect(validateReceipt(file('application/pdf', ''))).rejects.toThrow(
    'nonempty',
  )
  await expect(
    validateReceipt(file('image/svg+xml', '<svg/>')),
  ).rejects.toThrow('Choose')
  await expect(
    validateReceipt(file('application/pdf', '<html>')),
  ).rejects.toThrow('contents')
  expect(RECEIPT_URL_SECONDS).toBe(300)
})
it('validates exact expense amounts and required fields before upload', () => {
  const values = {
    date: '2026-10-19',
    description: ' Delivery ',
    category: ' Shipping ',
    vendor: ' Courier ',
    amount: '12.50',
    method: 'bkash',
    customLabel: '',
    receiptPath: null,
  }
  expect(expenseValues(values)).toMatchObject({
    amount_minor: 1250,
    description: 'Delivery',
    category: 'Shipping',
    vendor_name: 'Courier',
  })
  expect(() => expenseValues({ ...values, amount: '1.005' })).toThrow()
  expect(() => expenseValues({ ...values, amount: '0' })).toThrow()
  expect(() => expenseValues({ ...values, description: ' ' })).toThrow(
    'Description',
  )
  expect(() => expenseValues({ ...values, category: '' })).toThrow('Category')
})
