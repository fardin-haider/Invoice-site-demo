import { expect, it } from 'vitest'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import React from 'react'
import { renderToBuffer } from '@react-pdf/renderer'
import fontkit from '@react-pdf/fontkit'
import {
  InvoiceDocument,
  registerInvoiceFonts,
} from '../src/features/invoices/pdf/InvoiceDocument'
import { pdfFixture as fixture } from './pdf-fixture'
const sample = 'বাংলাদেশ গ্রাহক পণ্য মূল্য ৳ ক্ষ ত্র শ্র'
it('embeds a font with Bengali/taka glyphs and shapes Bengali conjuncts', () => {
  const font = fontkit.create(
    readFileSync('public/fonts/NotoSansBengali-Regular.ttf'),
  )
  for (const char of sample)
    expect(font.hasGlyphForCodePoint(char.codePointAt(0)!)).toBe(true)
  const run = font.layout(sample)
  expect(run.glyphs.every((g: { id: number }) => g.id !== 0)).toBe(true)
  expect(
    run.positions.every((p: { xAdvance: number }) =>
      Number.isFinite(p.xAdvance),
    ),
  ).toBe(true)
  const conjunct = font.layout('ক্ষ')
  expect(conjunct.glyphs.length).toBeLessThan([...'ক্ষ'].length)
})
it('generates all three PDFs with Bangla client/product names and an embedded font', async () => {
  registerInvoiceFonts(resolve('public/fonts'))
  for (const design_key of ['clean', 'classic', 'modern'] as const) {
    const buffer = await renderToBuffer(
      React.createElement(InvoiceDocument, {
        invoice: { ...fixture, design_key },
      }),
    )
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF')
    expect(buffer.toString('latin1')).toContain('/FontFile2')
    expect(buffer.length).toBeGreaterThan(5000)
    if (process.env.RD_INVOICE_PDF_TEST_OUTPUT) {
      mkdirSync(process.env.RD_INVOICE_PDF_TEST_OUTPUT, { recursive: true })
      writeFileSync(
        resolve(process.env.RD_INVOICE_PDF_TEST_OUTPUT, `${design_key}-bangla.pdf`),
        buffer,
      )
    }
  }
})
