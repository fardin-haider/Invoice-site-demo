BEGIN;
-- Integer minor units, bounded to values JavaScript can represent exactly.
CREATE DOMAIN public.money_minor AS bigint CHECK (VALUE BETWEEN 0 AND 9007199254740991);
CREATE DOMAIN public.currency_code AS text CHECK (VALUE ~ '^[A-Z]{3}$');

CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  email text, phone text, address text, notes text,
  UNIQUE (id, owner_id)
);

CREATE TABLE public.tax_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  rate_bps integer NOT NULL DEFAULT 0 CHECK (rate_bps BETWEEN 0 AND 10000),
  is_inclusive boolean NOT NULL DEFAULT false,
  UNIQUE (id, owner_id)
);

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  sku text CHECK (sku IS NULL OR length(btrim(sku)) > 0), description text,
  unit text NOT NULL DEFAULT 'piece',
  unit_price_minor public.money_minor NOT NULL DEFAULT 0,
  currency public.currency_code NOT NULL DEFAULT 'BDT',
  tax_rate_id uuid,
  FOREIGN KEY (tax_rate_id, owner_id) REFERENCES public.tax_rates(id, owner_id),
  UNIQUE (id, owner_id)
);

CREATE TABLE public.invoice_designs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
  design_key text NOT NULL CHECK (length(btrim(design_key)) > 0),
  configuration jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(configuration) = 'object'),
  UNIQUE (id, owner_id)
);

CREATE TABLE public.settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  business_name text NOT NULL DEFAULT '' CHECK (length(business_name) <= 160),
  address text NOT NULL DEFAULT '' CHECK (length(address) <= 1000),
  phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 50),
  email text NOT NULL DEFAULT '' CHECK (length(email) <= 320),
  website text NOT NULL DEFAULT '' CHECK (length(website) <= 2048),
  tax_id text NOT NULL DEFAULT '' CHECK (length(tax_id) <= 80),
  logo_path text CHECK (logo_path IS NULL OR logo_path LIKE owner_id::text || '/%'),
  default_currency public.currency_code NOT NULL DEFAULT 'BDT',
  invoice_number_pattern text NOT NULL DEFAULT 'INV-{YYYY}-{SEQ:5}'
    CHECK (length(invoice_number_pattern) BETWEEN 7 AND 80 AND invoice_number_pattern ~ '^[A-Za-z0-9/_-]*(\{YYYY\}[A-Za-z0-9/_-]*)*\{SEQ:[1-9]\}[A-Za-z0-9/_-]*(\{YYYY\}[A-Za-z0-9/_-]*)*$'),
  default_payment_terms_days integer NOT NULL DEFAULT 30 CHECK (default_payment_terms_days BETWEEN 0 AND 3650),
  payment_instructions text NOT NULL DEFAULT '' CHECK (length(payment_instructions) <= 5000),
  default_notes text NOT NULL DEFAULT '' CHECK (length(default_notes) <= 5000),
  default_terms text NOT NULL DEFAULT '' CHECK (length(default_terms) <= 5000),
  UNIQUE (owner_id)
);

CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  client_id uuid NOT NULL, design_id uuid,
  invoice_number text NOT NULL CHECK (length(invoice_number) BETWEEN 1 AND 160),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'void')),
  issue_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Dhaka')::date,
  due_date date CHECK (due_date IS NULL OR due_date >= issue_date),
  sent_at timestamptz, viewed_at timestamptz,
  currency public.currency_code NOT NULL DEFAULT 'BDT',
  subtotal_minor public.money_minor NOT NULL DEFAULT 0,
  discount_minor public.money_minor NOT NULL DEFAULT 0,
  tax_minor public.money_minor NOT NULL DEFAULT 0,
  total_minor public.money_minor NOT NULL DEFAULT 0,
  business_snapshot jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(business_snapshot) = 'object'),
  client_snapshot jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(client_snapshot) = 'object'),
  notes text, terms text,
  CHECK (discount_minor <= subtotal_minor),
  CHECK (total_minor = subtotal_minor - discount_minor + tax_minor),
  FOREIGN KEY (client_id, owner_id) REFERENCES public.clients(id, owner_id),
  FOREIGN KEY (design_id, owner_id) REFERENCES public.invoice_designs(id, owner_id),
  UNIQUE (owner_id, invoice_number),
  UNIQUE (id, owner_id),
  UNIQUE (id, owner_id, currency)
);

CREATE TABLE public.invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  invoice_id uuid NOT NULL, product_id uuid, tax_rate_id uuid,
  position integer NOT NULL CHECK (position >= 0),
  description text NOT NULL CHECK (length(btrim(description)) > 0),
  quantity numeric(12,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit text NOT NULL DEFAULT 'piece',
  currency public.currency_code NOT NULL DEFAULT 'BDT',
  unit_price_minor public.money_minor NOT NULL,
  tax_rate_bps integer NOT NULL DEFAULT 0 CHECK (tax_rate_bps BETWEEN 0 AND 10000),
  tax_name text NOT NULL DEFAULT '', tax_inclusive boolean NOT NULL DEFAULT false,
  subtotal_minor public.money_minor NOT NULL,
  discount_minor public.money_minor NOT NULL DEFAULT 0,
  tax_minor public.money_minor NOT NULL DEFAULT 0,
  total_minor public.money_minor NOT NULL,
  CHECK (discount_minor <= subtotal_minor),
  CHECK (total_minor = subtotal_minor - discount_minor + tax_minor),
  FOREIGN KEY (invoice_id, owner_id, currency) REFERENCES public.invoices(id, owner_id, currency),
  FOREIGN KEY (product_id, owner_id) REFERENCES public.products(id, owner_id),
  FOREIGN KEY (tax_rate_id, owner_id) REFERENCES public.tax_rates(id, owner_id)
);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  invoice_id uuid NOT NULL,
  amount_minor public.money_minor NOT NULL CHECK (amount_minor > 0),
  currency public.currency_code NOT NULL DEFAULT 'BDT',
  payment_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Dhaka')::date,
  method text NOT NULL CHECK (method IN ('cash', 'bank', 'bkash', 'nagad', 'custom')),
  custom_method_label text, reference text, notes text,
  CHECK (method <> 'custom' OR (custom_method_label IS NOT NULL AND length(btrim(custom_method_label)) > 0)),
  FOREIGN KEY (invoice_id, owner_id, currency) REFERENCES public.invoices(id, owner_id, currency)
);

CREATE TABLE public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  action text NOT NULL CHECK (length(btrim(action)) > 0),
  entity_type text NOT NULL, entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object')
);

-- Infrastructure only; this schema is not exposed through the Supabase Data API.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
CREATE TABLE private.invoice_counters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  last_value bigint NOT NULL DEFAULT 0 CHECK (last_value BETWEEN 0 AND 9007199254740991),
  UNIQUE (owner_id),
  CHECK (deleted_at IS NULL)
);
ALTER TABLE private.invoice_counters ENABLE ROW LEVEL SECURITY;
-- No policies/grants: only the tightly scoped numbering trigger can change it.

CREATE UNIQUE INDEX products_active_sku ON public.products(owner_id, sku) WHERE deleted_at IS NULL AND sku IS NOT NULL;
CREATE UNIQUE INDEX designs_active_key ON public.invoice_designs(owner_id, design_key) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX invoice_items_active_position ON public.invoice_items(invoice_id, position) WHERE deleted_at IS NULL;
CREATE INDEX invoices_client ON public.invoices(owner_id, client_id);
CREATE INDEX invoices_due ON public.invoices(owner_id, due_date) WHERE deleted_at IS NULL AND status = 'issued';
CREATE INDEX invoice_items_invoice ON public.invoice_items(owner_id, invoice_id);
CREATE INDEX payments_invoice ON public.payments(owner_id, invoice_id) WHERE deleted_at IS NULL;
CREATE INDEX products_tax ON public.products(owner_id, tax_rate_id);
CREATE INDEX invoice_items_product ON public.invoice_items(owner_id, product_id);
CREATE INDEX invoice_items_tax ON public.invoice_items(owner_id, tax_rate_id);
CREATE INDEX invoices_design ON public.invoices(owner_id, design_id);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients','products','tax_rates','invoices','invoice_items','payments','invoice_designs','settings','activity_log'] LOOP
    EXECUTE format('CREATE INDEX %I ON public.%I(owner_id) WHERE deleted_at IS NULL', t || '_active_owner', t);
  END LOOP;
END $$;
COMMIT;
