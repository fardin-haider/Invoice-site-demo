import type { DisplayItem } from '@/types/entities'

export function formatQuantity(quantity: string | number): string {
  const [whole, fraction = ''] = String(quantity).split('.')
  const trimmed = fraction.replace(/0+$/, '')
  return trimmed ? `${whole}.${trimmed}` : whole
}

// Persisted totals already include the line discount and rounded tax.
// Exclusive prices display their net amount; inclusive prices display gross.
export function lineAmount(
  item: Pick<DisplayItem, 'tax_inclusive' | 'total_minor' | 'tax_minor'>,
): number {
  return item.tax_inclusive
    ? item.total_minor
    : item.total_minor - item.tax_minor
}

export function hasInclusiveDiscount(items: DisplayItem[]): boolean {
  return items.some(
    (item) =>
      item.tax_inclusive && item.tax_rate_bps > 0 && item.discount_minor > 0,
  )
}
