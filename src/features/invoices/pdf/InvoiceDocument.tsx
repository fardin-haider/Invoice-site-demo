import { StatusWatermark } from '../StatusWatermark'
import { methodLabel } from '@/lib/finance'
import {
  Document,
  Page,
  View,
  Text,
  Image,
  StyleSheet,
  Font,
  Svg,
  G,
  Rect,
} from '@react-pdf/renderer'
import type { InvoiceDisplay } from '@/types/entities'
import { formatMoney, decimalString } from '@/lib/money'
import {
  formatQuantity,
  hasInclusiveDiscount,
  lineAmount,
} from './presentation'
export function registerInvoiceFonts(base = '/fonts') {
  Font.register({
    family: 'Invoice Bengali',
    fonts: [
      { src: `${base}/NotoSansBengali-Regular.ttf`, fontWeight: 400 },
      { src: `${base}/NotoSansBengali-Bold.ttf`, fontWeight: 700 },
    ],
  })
  Font.registerHyphenationCallback((word) => [word])
}
const s = StyleSheet.create({
  page: {
    fontFamily: 'Invoice Bengali',
    fontSize: 9,
    padding: 36,
    color: '#26352e',
    lineHeight: 1.4,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  logo: { width: 62, height: 55, objectFit: 'contain', marginBottom: 8 },
  title: { fontSize: 25, fontWeight: 700, marginBottom: 10 },
  small: { fontSize: 8, color: '#627167' },
  muted: { color: '#627167' },
  bold: { fontWeight: 700 },
  parties: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  party: { width: '47%' },
  label: {
    fontSize: 8,
    fontWeight: 700,
    marginBottom: 5,
    textTransform: 'uppercase',
  },
  tableHead: { flexDirection: 'row', padding: 7, fontWeight: 700, fontSize: 8 },
  row: {
    flexDirection: 'row',
    padding: 7,
    borderBottomWidth: 0.5,
    borderBottomColor: '#dbe2dc',
  },
  description: { width: '34%', paddingRight: 6 },
  qty: { width: '10%', textAlign: 'right' },
  price: { width: '18%', textAlign: 'right' },
  discount: { width: '18%', textAlign: 'right' },
  amount: { width: '20%', textAlign: 'right' },
  summary: { marginTop: 12, width: '52%', alignSelf: 'flex-end' },
  sumrow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  balance: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 9,
    marginTop: 6,
    fontWeight: 700,
    fontSize: 12,
  },
  block: { marginTop: 12 },
  footer: {
    position: 'absolute',
    bottom: 16,
    left: 36,
    right: 36,
    fontSize: 7,
    color: '#627167',
  },
  classic: { borderTopWidth: 3, borderBottomWidth: 1, paddingVertical: 12 },
  modern: { padding: 14, marginBottom: 16 },
  rule: { borderBottomWidth: 1, paddingBottom: 12 },
})
export function InvoiceDocument({ invoice: i }: { invoice: InvoiceDisplay }) {
  const { primary, accent } = invoiceColors(i.business)
  const money = (n: number) => formatMoney(n, i.currency)
  const showDiscountNote = hasInclusiveDiscount(i.items)
  const tableHeader = (
    <View style={[s.tableHead, { backgroundColor: accent }]}>
      <Text style={s.description}>Description</Text>
      <Text style={s.qty}>Qty</Text>
      <Text style={s.price}>Unit price</Text>
      <Text style={s.discount}>
        {showDiscountNote ? 'Discount*' : 'Discount'}
      </Text>
      <Text style={s.amount}>Amount</Text>
    </View>
  )
  const breakdown = Object.values(
    i.items.reduce<
      Record<
        string,
        { name: string; rate: number; inclusive: boolean; amount: number }
      >
    >((acc, item) => {
      const k = `${item.tax_name}|${item.tax_rate_bps}|${item.tax_inclusive}`
      acc[k] ??= {
        name: item.tax_name || 'No tax',
        rate: item.tax_rate_bps,
        inclusive: item.tax_inclusive,
        amount: 0,
      }
      acc[k].amount += item.tax_minor
      return acc
    }, {}),
  )
  return (
    <Document
      title={`${i.invoice_number || 'Draft invoice'} — ${i.business.business_name}`}
      author={i.business.business_name}
      language="bn-BD"
    >
      <Page size="A4" style={s.page}>
        <View fixed style={{ position: 'absolute', top: 0, left: 0, width: 595.28, height: 841.89 }}>
          <StatusWatermark status={i.computed_status} primitives={{ Svg, G, Rect, Text }} />
        </View>
        <PdfBrandHeader invoice={i} />
        <View style={s.parties}>
          <View style={s.party}>
            <Text style={s.label}>Bill to</Text>
            <Text style={s.bold}>{i.client.name}</Text>
            {i.client.address && <Text>{i.client.address}</Text>}
            {i.client.email && <Text>{i.client.email}</Text>}
            {i.client.phone && <Text>{i.client.phone}</Text>}
          </View>
          <View style={[s.party, { textAlign: 'right' }]}>
            <Text>Issue date: {i.issue_date}</Text>
            <Text>Due date: {i.due_date || '—'}</Text>
            <Text>Currency: {i.currency}</Text>
          </View>
        </View>
        {i.items.map((item, index) => (
          <View key={index} wrap={false}>
            {index === 0 && tableHeader}
            <View style={s.row}>
              <View style={s.description}>
                <Text>{item.description}</Text>
                <Text style={s.small}>
                  {item.unit}
                  {item.tax_name
                    ? ` · ${item.tax_name} ${decimalString(item.tax_rate_bps)}% ${item.tax_inclusive ? 'incl.' : 'excl.'}`
                    : ''}
                </Text>
              </View>
              <Text style={s.qty}>{formatQuantity(item.quantity)}</Text>
              <Text style={s.price}>{money(item.unit_price_minor)}</Text>
              <Text style={s.discount}>{money(item.discount_minor)}</Text>
              <Text style={s.amount}>{money(lineAmount(item))}</Text>
            </View>
          </View>
        ))}
        {showDiscountNote && (
          <Text style={[s.small, { marginTop: 5 }]}>
            * Discount shown net of inclusive tax.
          </Text>
        )}
        <View style={s.summary} wrap={false}>
          {[
            ['Subtotal (before tax)', i.subtotal_minor],
            ['Discount', i.discount_minor],
            ['Tax', i.tax_minor],
            ['Total', i.total_minor],
            ['Paid', i.paid_minor],
          ].map(([label, value]) => (
            <View style={s.sumrow} key={String(label)}>
              <Text>{label}</Text>
              <Text>{money(Number(value))}</Text>
            </View>
          ))}
          <View
            style={[s.balance, { backgroundColor: accent, color: primary }]}
          >
            <Text>
              {i.status === 'void' ? 'Voided balance' : 'Balance due'}
            </Text>
            <Text>{money(i.balance_due_minor)}</Text>
          </View>
        </View>
        {breakdown.some((t) => t.rate > 0) && (
          <View style={s.block} wrap={false}>
            <Text style={s.label}>Tax breakdown</Text>
            {breakdown
              .filter((t) => t.rate > 0)
              .map((t, index) => (
                <Text key={index}>
                  {t.name} · {decimalString(t.rate)}%{' '}
                  {t.inclusive ? 'inclusive' : 'exclusive'}: {money(t.amount)}
                </Text>
              ))}
          </View>
        )}
        {i.payments.length > 0 && (
          <View style={s.block}>
            <Text style={s.label}>Payment history</Text>
            {i.payments.map((p, index) => (
              <Text key={index}>
                {p.payment_date} ·{' '}
                {p.amount_minor < 0 ? 'Refund' : 'Payment'} · {methodLabel(p.method, p.custom_method_label)} ·{' '}
                {money(p.amount_minor)}
              </Text>
            ))}
          </View>
        )}
        {i.status === 'void' && (
          <View style={s.block}>
            <Text style={{ color: '#b33636', fontWeight: 700 }}>
              VOID — This invoice has been cancelled. No payment is requested.
            </Text>
          </View>
        )}
        {i.business.payment_instructions && (
          <View style={s.block}>
            <Text style={s.label} minPresenceAhead={28}>
              Payment instructions
            </Text>
            <Text>{i.business.payment_instructions}</Text>
          </View>
        )}
        {i.notes && (
          <View style={s.block}>
            <Text style={s.label} minPresenceAhead={28}>
              Notes
            </Text>
            <Text>{i.notes}</Text>
          </View>
        )}
        {i.terms && (
          <Text style={s.block} orphans={3} widows={2}>
            <Text style={s.label}>TERMS & CONDITIONS</Text>
            {'\n'}
            {i.terms}
          </Text>
        )}
        <Text
          style={s.footer}
          fixed
          render={({ pageNumber, totalPages }) =>
            `${i.invoice_number || 'Draft'} · ${pageNumber} / ${totalPages}`
          }
        />
      </Page>
    </Document>
  )
}

export const pdfStyles = s
export function invoiceColors(business: InvoiceDisplay['business']) {
  const primary = /^#[0-9a-f]{6}$/i.test(business.primary_color ?? '')
    ? business.primary_color
    : '#225b49'
  const accent = /^#[0-9a-f]{6}$/i.test(business.accent_color ?? '')
    ? business.accent_color
    : '#e8eee5'
  return { primary, accent }
}

export function PdfBrandHeader({ invoice: i, title = 'INVOICE' }: { invoice: Pick<InvoiceDisplay, 'business' | 'logo_url' | 'design_key' | 'invoice_number'>; title?: string }) {
  const { primary, accent } = invoiceColors(i.business)
  return (
        <View
          style={[
            s.header,
            i.design_key === 'classic'
              ? { ...s.classic, borderColor: primary }
              : i.design_key === 'modern'
                ? { ...s.modern, backgroundColor: accent }
                : s.rule,
          ]}
        >
          <View style={{ flexGrow: 1, flexBasis: 0, paddingRight: 12 }}>
            {i.logo_url && <Image src={i.logo_url} style={s.logo} />}
            <Text
              style={[
                s.bold,
                { fontSize: 15, color: primary, marginBottom: 5 },
              ]}
            >
              {i.business.business_name}
            </Text>
            <Text>{i.business.address}</Text>
            <Text>
              {[i.business.phone, i.business.email].filter(Boolean).join(' · ')}
            </Text>
            {i.business.website && <Text>{i.business.website}</Text>}
            {i.business.tax_id && <Text>BIN / VAT: {i.business.tax_id}</Text>}
          </View>
          <View style={{ width: 145, textAlign: 'right' }}>
            <Text style={[s.title, { color: primary }]}>{title}</Text>
            <Text>{i.invoice_number || 'Unnumbered draft'}</Text>

          </View>
        </View>
  )
}
