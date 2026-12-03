import type { ElementType } from 'react'
import type { InvoiceBalance } from '@/types/entities'

export type ComputedStatus = InvoiceBalance['computed_status']
// Badge palette; overdue uses the existing emerald color to reserve red for PAID.
// Draft is slate, void is near-black zinc for a distinct monochrome impression.
export const WATERMARK_STYLES = {
  draft: { label: 'DRAFT', color: '#334155', opacity: 0.11 },
  unpaid: { label: 'UNPAID', color: '#92400e', opacity: 0.11 },
  partial: { label: 'PARTIAL', color: '#1e40af', opacity: 0.11 },
  overdue: { label: 'OVERDUE', color: '#065f46', opacity: 0.12 },
  paid: { label: 'PAID', color: '#d00000', opacity: 0.20 },
  void: { label: 'VOID', color: '#3f3f46', opacity: 0.20 },
} as const
export const WATERMARK_ROTATION = -27

// The exact same SVG geometry renders in the browser and in React PDF.
// The parent places it absolutely, first in paint order, behind invoice text.
export function StatusWatermark({ status, primitives }: {
  status: ComputedStatus
  primitives?: { Svg: ElementType; G: ElementType; Rect: ElementType; Text: ElementType }
}) {
  const { Svg, G, Rect, Text } = primitives ?? { Svg: 'svg', G: 'g', Rect: 'rect', Text: 'text' }
  const style = WATERMARK_STYLES[status]
  return <Svg viewBox="0 0 600 840" width="100%" height="100%">
    <G opacity={style.opacity} transform={`rotate(${WATERMARK_ROTATION} 300 420)`}>
      <Rect x={85} y={367} width={430} height={106} fill="none" stroke={style.color} strokeWidth={5} />
      <Rect x={94} y={376} width={412} height={88} fill="none" stroke={style.color} strokeWidth={2} />
      <Text x={300} y={439} textAnchor="middle" fontFamily={primitives ? 'Invoice Bengali' : 'Noto Bengali, sans-serif'} fontSize={57} fontWeight={700} fill={style.color}>{style.label}</Text>
    </G>
  </Svg>
}
