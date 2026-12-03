import { parseMoney, decimalString } from '@/lib/money'
import { validDate } from '@/lib/finance'
import { clientSchema } from '@/features/clients/schema'
import type { Client, Product, TaxRate } from '@/types/entities'
import type { ImportSheet } from './parse'

export type ImportKind = 'clients' | 'products' | 'expenses'
export type Mapping = Record<string, string>
export type ImportRecord = Record<string, string>
export type PreviewRow = { row: number; values: ImportRecord; errors: string[] }
export type ImportContext = { clients: Client[]; products: Product[]; taxes: TaxRate[] }
export const importFields: Record<ImportKind, { key: string; label: string; required?: boolean }[]> = {
  clients: [{ key: 'name', label: 'Name', required: true }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' }, { key: 'address', label: 'Address' }, { key: 'notes', label: 'Notes' }],
  products: [{ key: 'name', label: 'Name', required: true }, { key: 'sku', label: 'SKU' }, { key: 'description', label: 'Description' }, { key: 'unit', label: 'Unit (default piece)' }, { key: 'price', label: 'Price', required: true }, { key: 'currency', label: 'Currency (default BDT)' }, { key: 'tax_rate', label: 'Existing tax rate name' }],
  expenses: [{ key: 'expense_date', label: 'Date (DD/MM/YYYY)', required: true }, { key: 'description', label: 'Description', required: true }, { key: 'category', label: 'Category', required: true }, { key: 'vendor_name', label: 'Vendor' }, { key: 'amount', label: 'Amount', required: true }, { key: 'currency', label: 'Currency (default BDT)' }, { key: 'method', label: 'Payment method', required: true }],
}
export const normalizeKey = (value: string) => value.trim().replace(/[ \t\r\n]+/g, ' ').toLowerCase()
export function normalizePhone(value: string): string {
  let phone = value.replace(/[০-৯]/g, c => String(c.charCodeAt(0) - 0x09e6)).replace(/[^0-9]/g, '')
  if (phone.startsWith('00880')) phone = phone.slice(2)
  if (phone.startsWith('880') && phone.length === 13) phone = '0' + phone.slice(3)
  return phone
}
export function parseDayFirst(value: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim())
  if (!match || Number(match[3]) < 1) throw new Error('Date must be DD/MM/YYYY.')
  return validDate(`${match[3]}-${match[2]}-${match[1]}`)
}
export function importMethod(value: string) {
  const label = value.trim()
  if (!label || label.length > 100) throw new Error('Payment method is required (up to 100 characters).')
  const key = label.toLowerCase()
  return ['cash', 'bank', 'bkash', 'nagad'].includes(key) ? { method: key, custom_method_label: '' } : { method: 'custom', custom_method_label: label }
}
export function suggestMapping(kind: ImportKind, headers: string[]): Mapping {
  const aliases: Record<string, string[]> = { tax_rate: ['tax rate', 'tax rate name'], expense_date: ['date', 'expense date'], vendor_name: ['vendor', 'vendor name'], method: ['method', 'payment method'] }
  return Object.fromEntries(importFields[kind].map(field => [field.key, String(headers.findIndex(h => [field.key.replaceAll('_', ' '), field.label.toLowerCase(), ...(aliases[field.key] || [])].includes(h.trim().toLowerCase())))]).map(([key, value]) => [key, value === '-1' ? '' : value]))
}
export function validateImport(kind: ImportKind, sheet: ImportSheet, mapping: Mapping, context: ImportContext): PreviewRow[] {
  const mapped = Object.values(mapping).filter(value => value !== '')
  if (new Set(mapped).size !== mapped.length) throw new Error('Map each source column only once.')
  for (const field of importFields[kind]) if (field.required && (mapping[field.key] === '' || mapping[field.key] == null)) throw new Error(`Map the required ${field.label} column.`)
  const rows = sheet.rows.map((row, i): PreviewRow => {
    const values = Object.fromEntries(importFields[kind].map(f => [f.key, mapping[f.key] === '' || mapping[f.key] == null ? '' : (row[Number(mapping[f.key])] || '').trim()]))
    const errors: string[] = []
    const check = (fn: () => void) => { try { fn() } catch (e) { errors.push(e instanceof Error ? e.message : 'Invalid value.') } }
    if (kind === 'clients') {
      const result = clientSchema.safeParse(values)
      if (!result.success) errors.push(...result.error.issues.map(e => `${String(e.path[0])}: ${e.message}`))
      if (values.email.length > 320) errors.push('Email must be at most 320 characters.')
    } else {
      values.currency = (values.currency || 'BDT').toUpperCase()
      if (!/^[A-Z]{3}$/.test(values.currency)) errors.push('Currency must be three letters.')
      const moneyKey = kind === 'products' ? 'price' : 'amount'
      check(() => { const amount = parseMoney(values[moneyKey]); if (kind === 'expenses' && amount === 0) throw new Error('Amount must be greater than zero.'); values[moneyKey] = decimalString(amount) })
      if (kind === 'products') {
        values.unit ||= 'piece'
        for (const [key, max, required] of [['name', 160, true], ['sku', 80, false], ['description', 2000, false], ['unit', 40, true]] as const)
          if ((required && !values[key]) || values[key].length > max) errors.push(`${key}: ${required ? 'required, ' : ''}maximum ${max} characters.`)
        if (values.tax_rate) {
          const matches = context.taxes.filter(t => !t.deleted_at && normalizeKey(t.name) === normalizeKey(values.tax_rate))
          if (matches.length !== 1) errors.push(matches.length ? 'Tax rate name is ambiguous; rename duplicate tax rates in Settings.' : `Unknown tax rate: ${values.tax_rate}.`)
          else values.tax_rate = matches[0].name
        }
      } else {
        check(() => { values.expense_date = parseDayFirst(values.expense_date) })
        check(() => { Object.assign(values, importMethod(values.method)) })
        for (const [key, max, required] of [['description', 1000, true], ['category', 100, true], ['vendor_name', 200, false]] as const)
          if ((required && !values[key]) || values[key].length > max) errors.push(`${key}: ${required ? 'required, ' : ''}maximum ${max} characters.`)
      }
    }
    return { row: i + 2, values, errors }
  })
  const keys = kind === 'clients' ? ['phone', 'email'] : kind === 'products' ? ['sku', 'name'] : []
  for (const key of keys) {
    const normalize = key === 'phone' ? normalizePhone : normalizeKey
    const existing = kind === 'clients' ? context.clients : context.products
    const existingKeys = new Set(existing.filter(r => !r.deleted_at).map(r => normalize(String((r as unknown as Record<string, unknown>)[key] || ''))).filter(Boolean))
    const groups = new Map<string, PreviewRow[]>()
    for (const row of rows) {
      const value = normalize(row.values[key])
      if (!value) continue
      if (existingKeys.has(value)) row.errors.push(`Duplicate ${key}: already exists.`)
      groups.set(value, [...(groups.get(value) || []), row])
    }
    for (const group of groups.values()) if (group.length > 1) for (const row of group) row.errors.push(`Duplicate ${key} within file (rows ${group.map(r => r.row).join(', ')}).`)
  }
  return rows
}
