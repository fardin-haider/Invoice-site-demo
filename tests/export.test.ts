import { expect, it } from 'vitest'
import Papa from 'papaparse'
import { readSheet } from 'read-excel-file/browser'
import { amountCell, csvText, escapeSpreadsheet, exportDate, dateInRange, xlsxBlob } from '../src/features/export/format'

it.each(['=1+1', '+SUM(A1)', '-cmd', '@SUM(A1)', ' \t=1', '\ttext', '\rtext'])('escapes spreadsheet input %j', value => {
  expect(escapeSpreadsheet(value)).toBe(`'${value}`)
})
it('writes BOM, quotes, multiline and Bangla text without corrupting exact amounts', () => {
  const csv = csvText({ name: 'Clients', headers: ['Name', 'Amount'], rows: [['বাংলা, "নাম"\nঠিকানা', amountCell(125050)], ['=1+1', amountCell(9007199254740991)]] })
  expect(csv.charCodeAt(0)).toBe(0xfeff)
  const rows = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data
  expect(rows[1]).toEqual(['বাংলা, "নাম"\nঠিকানা', '1250.50'])
  expect(rows[2]).toEqual(["'=1+1", '90071992547409.91'])
})
it('uses Dhaka boundaries while retaining date-only calendar values', () => {
  expect(exportDate('2026-10-18T18:00:00Z')).toBe('19/10/2026')
  expect(exportDate('2026-10-18')).toBe('18/10/2026')
  expect(dateInRange('2026-10-18T18:00:00Z', '2026-10-19', '2026-10-19')).toBe(true)
  expect(dateInRange('2026-10-18T17:59:59Z', '2026-10-19', '')).toBe(false)
})
it('round-trips XLSX sheets, safe text and amounts without losing large values', async () => {
  const blob = await xlsxBlob([
    { name: 'Clients', headers: ['Name', 'Amount'], rows: [['বাংলা', amountCell(125050)], ['=1+1', amountCell(9007199254740991)]] },
    { name: 'Refunds', headers: ['Kind', 'Amount'], rows: [['Refund', amountCell(1250)]] },
  ])
  const buffer = await blob.arrayBuffer()
  const clients = await readSheet(buffer, 'Clients', { parseNumber: s => s })
  expect(clients[1]).toEqual(['বাংলা', '1250.5'])
  expect(clients[2]).toEqual(["'=1+1", '90071992547409.91'])
  expect(await readSheet(buffer, 'Refunds', { parseNumber: s => s })).toEqual([['Kind', 'Amount'], ['Refund', '12.5']])
})
