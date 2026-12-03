import type {
  Client,
  ActivityLog,
  Product,
  TaxRate,
  Design,
  Invoice,
  InvoiceItem,
  InvoiceBalance,
  Payment,
  PaymentBalance,
  PaymentRefund,
  PaymentEvent,
  Expense,
} from './entities'
// Phase 1 API surface. Regenerate full types with the Supabase CLI when adding later features.
export type SettingsFields = {
  primary_color: string
  accent_color: string
  business_name: string
  address: string
  phone: string
  email: string
  website: string
  tax_id: string
  logo_path: string | null
  default_currency: string
  invoice_number_pattern: string
  default_payment_terms_days: number
  payment_instructions: string
  default_notes: string
  default_terms: string
}
export type SettingsRow = SettingsFields & {
  id: string
  owner_id: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}
export type Database = {
  public: {
    Tables: {
      activity_log: Table<ActivityLog>
      clients: Table<Client>
      products: Table<Product>
      tax_rates: Table<TaxRate>
      invoice_designs: Table<Design>
      invoices: Table<Invoice>
      invoice_items: Table<InvoiceItem>
      payments: Table<Payment>
      payment_refunds: Table<PaymentRefund>
      expenses: Table<Expense>
      settings: {
        Row: SettingsRow
        Insert: Partial<SettingsRow> & { owner_id: string }
        Update: Partial<SettingsRow>
        Relationships: []
      }
    }
    Views: {
      invoice_balances: { Row: InvoiceBalance; Relationships: [] }
      payment_balances: { Row: PaymentBalance; Relationships: [] }
      payment_events: { Row: PaymentEvent; Relationships: [] }
    }
    Functions: {
      import_records: { Args: { p_kind: string; p_rows: Record<string, string>[]; p_batch_id: string; p_filename: string }; Returns: { batch_id: string; count: number } }
      undo_import: { Args: { p_batch_id: string }; Returns: number }
      dashboard_report: { Args: { p_currency?: string }; Returns: unknown }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}

type Table<T> = {
  Row: T
  Insert: Partial<T>
  Update: Partial<T>
  Relationships: []
}
