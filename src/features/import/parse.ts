import Papa from 'papaparse'
import { unzipSync, strFromU8 } from 'fflate'
import readXlsxFile from 'read-excel-file/browser'

import { checkFile, MAX_FILE_BYTES, MAX_ROWS, MAX_COLUMNS, MAX_EXPANDED_BYTES } from './limits'
export { checkFile, MAX_FILE_BYTES, MAX_ROWS, MAX_COLUMNS, MAX_EXPANDED_BYTES } from './limits'
export type ImportSheet = { name: string; headers: string[]; rows: string[][] }
function normalizeSheet(name: string, data: string[][]): ImportSheet {
  if (data.length < 2) throw new Error(`${name}: include a header and at least one data row.`)
  if (data.length > MAX_ROWS + 1) throw new Error('Maximum 2,000 data rows per file.')
  const headers = data[0].map((h, index) => h.trim() || `Column ${index + 1}`)
  if (!headers.length || headers.length > MAX_COLUMNS) throw new Error('Maximum 100 columns.')
  if (data.some(row => row.length > headers.length)) throw new Error('A row has more columns than the header.')
  return { name, headers, rows: data.slice(1).map(row => headers.map((_, i) => row[i] ?? '')) }
}
export function parseCsv(text: string): ImportSheet[] {
  if (new TextEncoder().encode(text).length > MAX_FILE_BYTES) throw new Error('File exceeds 5 MiB.')
  const result = Papa.parse<string[]>(text, { skipEmptyLines: 'greedy', dynamicTyping: false, preview: MAX_ROWS + 2 })
  const errors = result.errors.filter(error => error.code !== 'UndetectableDelimiter')
  if (errors.length) throw new Error(`CSV row ${(errors[0].row ?? 0) + 1}: ${errors[0].message}`)
  return [normalizeSheet('CSV', result.data)]
}
// Check ZIP declared sizes before inflating, then worksheet coordinates before the
// XLSX library allocates a sparse grid. No formulas or macros enter an import.
export function preflightXlsx(buffer: ArrayBuffer) {
  let bytes = 0, entries = 0, totalRows = 0
  const files = unzipSync(new Uint8Array(buffer), { filter: entry => {
    bytes += entry.originalSize; entries++
    if (bytes > MAX_EXPANDED_BYTES || entries > 1000) throw new Error('XLSX expands beyond the supported workbook size.')
    if (/vbaProject\.bin$/i.test(entry.name)) throw new Error('Macro workbooks are not supported.')
    return /^xl\/worksheets\/[^/]+\.xml$/.test(entry.name)
  } })
  for (const data of Object.values(files)) {
    const xml = strFromU8(data)
    if (/<(?:\w+:)?f(?:\s|>|\/)/.test(xml)) throw new Error('XLSX formulas are not imported. Paste values into a new workbook first.')
    const rows = [...xml.matchAll(/<(?:\w+:)?row\b[^>]*>/g)]
    totalRows += Math.max(0, rows.length - 1)
    if (totalRows > MAX_ROWS || rows.length > MAX_ROWS + 1) throw new Error('Maximum 2,000 data rows per file, including all sheets.')
    for (const row of rows) {
      const coordinate = /\br\s*=\s*(["'])(.*?)\1/.exec(row[0])?.[2]
      if (coordinate && (!/^\d+$/.test(coordinate) || Number(coordinate) > MAX_ROWS + 1)) throw new Error('XLSX exceeds 2,000 rows.')
    }
    for (const cell of xml.matchAll(/<(?:\w+:)?c\b[^>]*>/g)) {
      const coordinate = /\br\s*=\s*(["'])(.*?)\1/.exec(cell[0])?.[2]
      if (!coordinate || !/^[A-Z]+[1-9][0-9]*$/.test(coordinate)) throw new Error('Unsupported XLSX cell coordinate.')
      const [, letters, row] = /^([A-Z]+)([0-9]+)$/.exec(coordinate)!
      const column = [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)
      if (column > MAX_COLUMNS || Number(row) > MAX_ROWS + 1) throw new Error('XLSX exceeds 2,000 rows or 100 columns.')
    }
  }
}
export async function parseUpload(name: string, buffer: ArrayBuffer): Promise<ImportSheet[]> {
  checkFile(name, buffer.byteLength)
  if (/\.csv$/i.test(name)) return parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(buffer))
  preflightXlsx(buffer)
  // Preserve numeric XML lexemes as strings: never convert money through Number.
  const sheets = await readXlsxFile<string>(buffer, { parseNumber: value => value, trim: false })
  return sheets.filter(sheet => sheet.data.length > 1).map(sheet => normalizeSheet(sheet.sheet, sheet.data.map(row => row.map(cell => {
    if (cell instanceof Date) {
      if (cell.getUTCHours() || cell.getUTCMinutes() || cell.getUTCSeconds()) throw new Error('Use date-only Excel cells without a time.')
      return cell.toISOString().slice(0, 10).split('-').reverse().join('/')
    }
    return cell == null ? '' : String(cell)
  }))))
}
