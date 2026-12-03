import { expect, it, vi } from 'vitest'
import {
  downloadZip,
  MAX_BULK_INVOICES,
} from '../src/features/invoices/pdf/export'
it('rejects empty and oversized ZIP batches before loading any invoice', async () => {
  const load = vi.fn(),
    progress = vi.fn()
  expect(MAX_BULK_INVOICES).toBe(20)
  await expect(downloadZip([], load, progress)).rejects.toThrow('1–20')
  await expect(
    downloadZip(
      Array.from({ length: 21 }, (_, i) => String(i)),
      load,
      progress,
    ),
  ).rejects.toThrow('1–20')
  expect(load).not.toHaveBeenCalled()
})
