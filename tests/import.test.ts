import { expect, it } from 'vitest'
import writeXlsxFile from 'write-excel-file/browser'
import { zipSync, strToU8 } from 'fflate'
import { checkFile, MAX_FILE_BYTES, parseCsv, parseUpload, preflightXlsx } from '../src/features/import/parse'
import { importMethod, normalizePhone, parseDayFirst, suggestMapping, validateImport, type ImportContext } from '../src/features/import/validation'
import type { Client, Product, TaxRate } from '../src/types/entities'

const context: ImportContext = { clients: [], products: [], taxes: [{ id: 'tax-id', name: 'VAT 15%', deleted_at: null } as TaxRate] }
it('parses BOM, Bangla, quoted commas/newlines and preserves leading zeros', () => {
  const sheet = parseCsv('\uFEFFName,Phone,Notes\r\nবাংলা,01700123456,"one, two\nthree"')[0]
  expect(sheet.rows[0]).toEqual(['বাংলা', '01700123456', 'one, two\nthree'])
})
it('rejects malformed CSV, oversized files, row/column excess and unsupported formats', async () => {
  expect(() => parseCsv('Name,Notes\nA,"broken')).toThrow('CSV row')
  expect(() => checkFile('book.xlsx', MAX_FILE_BYTES + 1)).toThrow('5 MiB')
  expect(() => checkFile('book.xls', 100)).toThrow('CSV or XLSX')
  expect(() => parseCsv('Name\n' + Array.from({ length: 2001 }, () => 'A').join('\n'))).toThrow('2,000')
  expect(() => parseCsv(Array.from({ length: 101 }, (_, i) => `C${i}`).join(',') + '\nA')).toThrow('100 columns')
  expect(() => parseCsv('Name\nA,B')).toThrow('more columns')
})
it.each([['01/02/2026', '2026-02-01'], ['29/02/2024', '2024-02-29'], ['31/12/2026', '2026-12-31']])('parses day-first %s visibly as %s', (input, expected) => expect(parseDayFirst(input)).toBe(expected))
it.each(['02/30/2026', '29/02/2025', '31/04/2026', '2026-01-02', '1/2/26', '01/01/0000'])('rejects ambiguous/invalid date %s', input => expect(() => parseDayFirst(input)).toThrow())
it('parses money exactly and flags precision/range errors without rounding', () => {
  const sheet = parseCsv('Name,Price\nOne,1250.50\nTwo,1.005\nThree,90071992547409.92')[0]
  const rows = validateImport('products', sheet, suggestMapping('products', sheet.headers), context)
  expect(rows[0].values.price).toBe('1250.50')
  expect(rows[0].errors).toEqual([])
  expect(rows[1].errors.length).toBeGreaterThan(0)
  expect(rows[2].errors.length).toBeGreaterThan(0)
})
it('matches tax names, rejects unknown/ambiguous names and never auto-creates them', () => {
  const sheet = parseCsv('Name,Price,Tax rate\nOne,10,vat 15%\nTwo,20,Unknown\nThree,30,')[0]
  const rows = validateImport('products', sheet, suggestMapping('products', sheet.headers), context)
  expect(rows[0].values.tax_rate).toBe('VAT 15%')
  expect(rows[0].errors).toEqual([])
  expect(rows[1].errors.join()).toContain('Unknown tax rate')
  expect(rows[2].errors).toEqual([])
  const duplicateTax = { ...context, taxes: [...context.taxes, { ...context.taxes[0], id: 'other' }] }
  expect(validateImport('products', sheet, suggestMapping('products', sheet.headers), duplicateTax)[0].errors.join()).toContain('ambiguous')
})
it('detects normalized duplicates against records and all colliding file rows', () => {
  expect(normalizePhone('+880 1700-123456')).toBe('01700123456')
  expect(normalizePhone('০১৭০০১২৩৪৫৬')).toBe('01700123456')
  const sheet = parseCsv('Name,Phone,Email\nOne,+880 1700-123456,ONE@example.com\nTwo,01700123456,one@example.com\nThree,,deleted@example.com')[0]
  const rows = validateImport('clients', sheet, suggestMapping('clients', sheet.headers), { ...context, clients: [{ email: 'one@example.com', phone: '', deleted_at: null }, { email: 'deleted@example.com', deleted_at: '2026-01-01' }] as Client[] })
  expect(rows[0].errors.join()).toContain('already exists')
  expect(rows[0].errors.join()).toContain('rows 2, 3')
  expect(rows[1].errors.join()).toContain('Duplicate phone')
  expect(rows[2].errors).toEqual([])
  const products = parseCsv('Name,SKU,Price\nBOOK,A1,10\nNew,B2,20')[0]
  expect(validateImport('products', products, suggestMapping('products', products.headers), { ...context, products: [{ name: 'book', sku: 'b2', deleted_at: null }] as Product[] }).every(r => r.errors.length > 0)).toBe(true)
})
it('maps payment methods and free-text categories while previewing normalized dates', () => {
  expect(importMethod('bKash')).toEqual({ method: 'bkash', custom_method_label: '' })
  expect(importMethod(' Bank ')).toEqual({ method: 'bank', custom_method_label: '' })
  expect(importMethod('Cheque')).toEqual({ method: 'custom', custom_method_label: 'Cheque' })
  const sheet = parseCsv('Date,Description,Category,Amount,Method\n01/02/2026,Delivery,আমার বিভাগ,12.50,Cheque')[0]
  const row = validateImport('expenses', sheet, suggestMapping('expenses', sheet.headers), context)[0]
  expect(row.errors).toEqual([])
  expect(row.values).toMatchObject({ expense_date: '2026-02-01', category: 'আমার বিভাগ', amount: '12.50', currency: 'BDT', method: 'custom', custom_method_label: 'Cheque' })
})
it('requires mapped fields and rejects reused columns', () => {
  const sheet = parseCsv('Name,Phone\nOne,017')[0]
  expect(() => validateImport('clients', sheet, { name: '' }, context)).toThrow('required')
  expect(() => validateImport('clients', sheet, { name: '0', phone: '0' }, context)).toThrow('only once')
})
it('reads XLSX numbers as exact text, dates as day-first, and retains Bangla', async () => {
  const blob = await writeXlsxFile([
    ['Name', 'Price', 'Date'],
    ['বাংলা', { value: 1250.5, type: Number }, { value: new Date('2026-02-01T00:00:00Z'), type: Date, format: 'dd/mm/yyyy' }],
  ], { sheet: 'Products' }).toBlob()
  const sheets = await parseUpload('book.xlsx', await blob.arrayBuffer())
  expect(sheets[0].name).toBe('Products')
  expect(sheets[0].rows[0]).toEqual(['বাংলা', '1250.5', '01/02/2026'])
})
it('rejects XLSX formulas, sparse oversized grids and decompression bombs before reading', () => {
  const zip = (xml: string) => zipSync({ 'xl/worksheets/sheet1.xml': strToU8(xml) }).buffer as ArrayBuffer
  expect(() => preflightXlsx(zip('<worksheet><row r="1"><c r="A1"><f>1+1</f><v>2</v></c></row></worksheet>'))).toThrow('formulas')
  expect(() => preflightXlsx(zip('<worksheet><row r="1000000"><c r="A1000000"/></row></worksheet>'))).toThrow('2,000')
  expect(() => preflightXlsx(zip("<worksheet><row r='1000000'><c r='A1000000'/></row></worksheet>"))).toThrow('2,000')
  expect(() => preflightXlsx(zip('x'.repeat(21 * 1024 * 1024)))).toThrow('expands')
})
