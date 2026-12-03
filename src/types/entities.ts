export type BaseRow = {
  id: string
  owner_id: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}
export type Client = BaseRow & {
  import_batch_id?: string | null
  name: string
  email: string | null
  phone: string | null
  address: string | null
  notes: string | null
  archived_at: string | null
}
export type Product = BaseRow & {
  import_batch_id?: string | null
  name: string
  sku: string | null
  description: string | null
  unit: string
  unit_price_minor: number
  currency: string
  tax_rate_id: string | null
}
export type TaxRate = BaseRow & {
  name: string
  rate_bps: number
  is_inclusive: boolean
}
export type Design = BaseRow & {
  name: string
  design_key: string
  configuration: Record<string, unknown>
}
export type BusinessSnapshot = {
  business_name: string
  address: string
  phone: string
  email: string
  website: string
  tax_id: string
  logo_path?: string | null
  primary_color: string
  accent_color: string
  payment_instructions: string
}
export type ClientSnapshot = {
  name: string
  email: string | null
  phone: string | null
  address: string | null
}
export type Invoice = BaseRow & {
  client_id: string
  design_id: string | null
  design_key: 'clean' | 'classic' | 'modern'
  invoice_number: string | null
  status: 'draft' | 'issued' | 'void'
  issue_date: string
  due_date: string | null
  sent_at: string | null
  viewed_at: string | null
  currency: string
  subtotal_minor: number
  discount_minor: number
  tax_minor: number
  total_minor: number
  business_snapshot: BusinessSnapshot
  client_snapshot: ClientSnapshot
  notes: string | null
  terms: string | null
  archived_at: string | null
  public_token: string
}
export type InvoiceBalance = Invoice & {
  paid_minor: number
  balance_due_minor: number
  computed_status: 'draft' | 'unpaid' | 'partial' | 'paid' | 'overdue' | 'void'
  is_partial: boolean
  is_overdue: boolean
}
export type InvoiceItem = BaseRow & {
  invoice_id: string
  product_id: string | null
  tax_rate_id: string | null
  position: number
  description: string
  quantity: number | string
  unit: string
  currency: string
  unit_price_minor: number
  tax_name: string
  tax_rate_bps: number
  tax_inclusive: boolean
  discount_type: 'percent' | 'fixed'
  discount_input: number
  subtotal_minor: number
  discount_minor: number
  tax_minor: number
  total_minor: number
}
export type Payment = BaseRow & {
  invoice_id: string
  amount_minor: number
  currency: string
  payment_date: string
  method: string
  custom_method_label: string | null
  reference: string | null
  notes: string | null
}
export type DisplayItem = Pick<
  InvoiceItem,
  | 'description'
  | 'quantity'
  | 'unit'
  | 'unit_price_minor'
  | 'tax_name'
  | 'tax_rate_bps'
  | 'tax_inclusive'
  | 'subtotal_minor'
  | 'discount_minor'
  | 'tax_minor'
  | 'total_minor'
>
export type DisplayPayment = Pick<
  Payment,
  'amount_minor' | 'payment_date' | 'method' | 'custom_method_label'
>
export type InvoiceDisplay = Pick<
  InvoiceBalance,
  | 'invoice_number'
  | 'status'
  | 'computed_status'
  | 'issue_date'
  | 'due_date'
  | 'currency'
  | 'subtotal_minor'
  | 'discount_minor'
  | 'tax_minor'
  | 'total_minor'
  | 'paid_minor'
  | 'balance_due_minor'
  | 'notes'
  | 'terms'
  | 'design_key'
> & {
  business: Omit<BusinessSnapshot, 'logo_path'>
  client: ClientSnapshot
  items: DisplayItem[]
  payments: DisplayPayment[]
  logo_url: string | null
}

export type PaymentBalance = Payment & {
  refunded_minor: number
  net_minor: number
}
export type PaymentRefund = BaseRow & {
  payment_id: string
  invoice_id: string
  amount_minor: number
  currency: string
  refund_date: string
  reference: string | null
  notes: string | null
}
export type PaymentEvent = {
  id: string
  owner_id: string
  invoice_id: string
  payment_id: string
  event_date: string
  amount_minor: number
  currency: string
  method: string
  custom_method_label: string | null
  kind: 'payment' | 'refund'
}
export type Expense = BaseRow & {
  import_batch_id?: string | null
  expense_date: string
  description: string
  category: string
  vendor_name: string
  amount_minor: number
  currency: string
  method: string
  custom_method_label: string | null
  receipt_path: string | null
}

export type ActivityLog = BaseRow & { action: string; entity_type: string; entity_id: string | null; metadata: Record<string, unknown> }
