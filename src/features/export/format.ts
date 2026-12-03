import { decimalString } from '@/lib/money'
import { validDate } from '@/lib/finance'

export type ExportCell = string | { decimal: string }
export type ExportDataset = { name: string; headers: string[]; rows: ExportCell[][] }
export const amountCell = (minor: number): ExportCell => ({ decimal: `${minor < 0 ? '-' : ''}${decimalString(Math.abs(minor))}` })
export const cellText = (cell: ExportCell) => typeof cell === 'string' ? cell : cell.decimal

// Also escape whitespace/control-prefixed formulas. Quoting alone is insufficient.
export function escapeSpreadsheet(value: string): string {
  return /^[\s\u0000-\u001f]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? `'${value}` : value
}
export function csvText(dataset: ExportDataset): string {
  const quote = (value: ExportCell) => `"${escapeSpreadsheet(cellText(value)).replaceAll('"', '""')}"`
  return '\uFEFF' + [dataset.headers, ...dataset.rows].map(row => row.map(quote).join(',')).join('\r\n') + '\r\n'
}
export function dhakaDay(timestamp: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(timestamp)) return validDate(timestamp)
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid export date.')
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)
  const part = (type: string) => parts.find(p => p.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}
export function exportDate(value: string | null): string {
  if (!value) return ''
  return dhakaDay(value).split('-').reverse().join('/')
}
export function dateInRange(date: string, from: string, to: string): boolean {
  const day = dhakaDay(date)
  return (!from || day >= from) && (!to || day <= to)
}
export async function xlsxBlob(datasets: ExportDataset[]): Promise<Blob> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  return writeXlsxFile(datasets.map(dataset => ({
    sheet: dataset.name,
    columns: dataset.headers.map(() => ({ width: 23 })),
    data: [dataset.headers.map(value => ({ value: escapeSpreadsheet(value), type: String, fontWeight: 'bold' as const })), ...dataset.rows.map(row => row.map(cell => {
      // Excel stores at most 15 significant digits. Keep larger exact amounts as text.
      if (typeof cell !== 'string' && cell.decimal.replace(/[-.]/g, '').replace(/^0+/, '').length <= 15)
        return { value: Number(cell.decimal), type: Number, format: '0.00' }
      return { value: escapeSpreadsheet(cellText(cell)), type: String }
    }))],
  }))).toBlob()
}
