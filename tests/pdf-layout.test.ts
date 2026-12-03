import { beforeAll, expect, it } from 'vitest'
import React from 'react'
import { renderToBuffer } from '@react-pdf/renderer'
import { resolve } from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import {
  InvoiceDocument,
  registerInvoiceFonts,
} from '../src/features/invoices/pdf/InvoiceDocument'
import type { InvoiceDisplay } from '../src/types/entities'
import { pdfFixture } from './pdf-fixture'
import { calculateLine, sumLines } from '../src/lib/money'

// Inspect the renderer's final paginated text runs, not the unpaginated JSX.
type LayoutNode = {
  children?: LayoutNode[]
  lines?: { runs: { string: string }[] }[]
}
function renderedLines(node: LayoutNode): string[] {
  if (node.lines)
    return node.lines.map((line) =>
      line.runs
        .map((run) => run.string)
        .join('')
        .trimEnd(),
    )
  return (node.children ?? []).flatMap(renderedLines)
}
async function render(invoice: InvoiceDisplay, name: string) {
  let pages: string[][] = []
  const document = React.cloneElement(InvoiceDocument({ invoice }), {
    onRender: (result: unknown) => {
      const layout = (result as { _INTERNAL__LAYOUT__DATA_: LayoutNode })
        ._INTERNAL__LAYOUT__DATA_
      pages = (layout.children ?? []).map(renderedLines)
    },
  })
  const buffer = await renderToBuffer(document)
  if (process.env.RD_INVOICE_PDF_TEST_OUTPUT) {
    mkdirSync(process.env.RD_INVOICE_PDF_TEST_OUTPUT, { recursive: true })
    writeFileSync(
      resolve(process.env.RD_INVOICE_PDF_TEST_OUTPUT, `${name}.pdf`),
      buffer,
    )
  }
  return pages
}
beforeAll(() => registerInvoiceFonts(resolve('public/fonts')))

it('uses the wider modern header for a normal business address', async () => {
  const address =
    'House 12, Road 4, Dhanmondi Residential Area, Dhaka 1209, Bangladesh'
  const pages = await render(
    {
      ...pdfFixture,
      design_key: 'modern',
      business: { ...pdfFixture.business, address },
    },
    'modern-address',
  )
  expect(pages[0]).toContain(address)
})

it.each(['clean', 'classic', 'modern'] as const)(
  '%s renders net exclusive amounts and gross inclusive amounts with a conditional discount marker',
  async (design_key) => {
    const items = [false, true].map((inclusive) => ({
      ...calculateLine({
        quantity: '1',
        unit_price: inclusive ? '115.00' : '100.00',
        discount_type: 'percent',
        discount_value: '10',
        tax_rate_bps: 1500,
        tax_inclusive: inclusive,
      }),
      description: inclusive ? 'Inclusive item' : 'Exclusive item',
      unit: 'piece',
      tax_name: 'VAT',
      tax_rate_bps: 1500,
      tax_inclusive: inclusive,
    }))
    const totals = sumLines(items)
    const pages = await render(
      {
        ...pdfFixture,
        design_key,
        items,
        ...totals,
        paid_minor: 0,
        balance_due_minor: totals.total_minor,
        payments: [],
        computed_status: 'unpaid',
      },
      `${design_key}-mixed-tax`,
    )
    const lines = pages.flat()
    expect(
      lines.slice(
        lines.indexOf('Exclusive item'),
        lines.indexOf('Exclusive item') + 6,
      ),
    ).toEqual([
      'Exclusive item',
      'piece · VAT 15.00% excl.',
      '1',
      '৳100.00',
      '৳10.00',
      '৳90.00',
    ])
    expect(
      lines.slice(
        lines.indexOf('Inclusive item'),
        lines.indexOf('Inclusive item') + 6,
      ),
    ).toEqual([
      'Inclusive item',
      'piece · VAT 15.00% incl.',
      '1',
      '৳115.00',
      '৳10.00',
      '৳103.50',
    ])
    expect(lines).toContain('Discount*')
    expect(lines).toContain('* Discount shown net of inclusive tax.')
  },
)

it.each(['clean', 'classic', 'modern'] as const)(
  '%s moves a short terms block intact when it reaches the page boundary',
  async (design_key) => {
    for (const count of [15, 16, 17]) {
      const pages = await render(
        {
          ...pdfFixture,
          design_key,
          notes: Array.from(
            { length: count },
            (_, n) => `Delivery note ${n + 1}.`,
          ).join('\n'),
          terms:
            'Payment is due within thirty days.\nPlease retain this invoice for your records.',
        },
        `${design_key}-boundary-${count}`,
      )
      const headingPage = pages.find((page) =>
        page.includes('TERMS & CONDITIONS'),
      )!
      expect(headingPage).toContain('Payment is due within thirty days.')
      expect(headingPage).toContain(
        'Please retain this invoice for your records.',
      )
    }
  },
)

it.each(['clean', 'classic', 'modern'] as const)(
  '%s fits a short invoice on one page with compact quantities and no discount footnote',
  async (design_key) => {
    const pages = await render(
      { ...pdfFixture, design_key },
      `${design_key}-short`,
    )
    expect(pages).toHaveLength(1)
    expect(pages[0]).toContain('1')
    expect(pages[0]).not.toContain('1.000')
    expect(pages[0]).toContain('Discount')
    expect(pages[0].join(' ')).not.toContain('Discount*')
    expect(pages[0].join(' ')).not.toContain('Discount shown net')
    expect(pages[0]).toContain('TERMS & CONDITIONS')
  },
)

it.each(['clean', 'classic', 'modern'] as const)(
  '%s keeps terms with text and never repeats the table header on text-only pages',
  async (design_key) => {
    const pages = await render(
      {
        ...pdfFixture,
        design_key,
        notes: Array.from(
          { length: 42 },
          (_, n) => `Delivery note ${n + 1}: Handle the products carefully.`,
        ).join('\n'),
        terms:
          'Payment is due within thirty days.\nPlease retain this invoice for your records.',
      },
      `${design_key}-multipage`,
    )
    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) {
      if (page.includes('Description'))
        expect(page.join(' ')).toContain(pdfFixture.items[0].description)
      if (page.includes('TERMS & CONDITIONS')) {
        expect(page).toContain('Payment is due within thirty days.')
        expect(page).toContain('Please retain this invoice for your records.')
      }
    }
    expect(pages.flat().filter((line) => line === 'Description')).toHaveLength(
      1,
    )
    expect(
      pages.flat().filter((line) => line === 'TERMS & CONDITIONS'),
    ).toHaveLength(1)
  },
)

it('allows long terms to span pages while keeping the heading with the first lines', async () => {
  const pages = await render(
    {
      ...pdfFixture,
      terms: Array.from(
        { length: 120 },
        (_, n) =>
          `Condition ${n + 1}: Payment must follow the agreed schedule.`,
      ).join('\n'),
    },
    'long-terms',
  )
  expect(pages.length).toBeGreaterThan(2)
  const headingPage = pages.find((page) => page.includes('TERMS & CONDITIONS'))!
  expect(headingPage).toContain(
    'Condition 1: Payment must follow the agreed schedule.',
  )
  expect(headingPage).toContain(
    'Condition 2: Payment must follow the agreed schedule.',
  )
  expect(pages.flat()).toContain(
    'Condition 120: Payment must follow the agreed schedule.',
  )
})


it.each(['clean', 'classic', 'modern'] as const)(
  '%s keeps every status watermark outside pagination flow', async design_key => {
    for (const computed_status of ['draft', 'unpaid', 'partial', 'overdue', 'paid', 'void'] as const) {
      const pages = await render({ ...pdfFixture, design_key, computed_status }, `${design_key}-${computed_status}`)
      expect(pages).toHaveLength(1)
      expect(pages[0]).toContain('Balance due')
      expect(pages[0]).toContain(pdfFixture.items[0].description)
    }
  },
)
