BEGIN;
-- Additive migration: existing rows, allocated numbers and counters are retained.
ALTER TABLE public.clients ADD COLUMN archived_at timestamptz;
ALTER TABLE public.invoices ADD COLUMN archived_at timestamptz;
ALTER TABLE public.invoices ADD COLUMN design_key text NOT NULL DEFAULT 'clean' CHECK (design_key IN ('clean','classic','modern'));
ALTER TABLE public.invoices ADD COLUMN public_token text NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') CHECK (public_token ~ '^[0-9a-f]{64}$');
CREATE UNIQUE INDEX invoices_public_token ON public.invoices(public_token);
ALTER TABLE public.invoices ALTER COLUMN invoice_number DROP NOT NULL;
ALTER TABLE public.invoice_items ADD COLUMN discount_type text NOT NULL DEFAULT 'fixed' CHECK (discount_type IN ('fixed','percent'));
ALTER TABLE public.invoice_items ADD COLUMN discount_input public.money_minor NOT NULL DEFAULT 0;
-- Preserve legacy monetary totals. This metadata describes the gross input discount.
UPDATE public.invoice_items SET discount_input = CASE WHEN tax_inclusive
  THEN least(round(discount_minor::numeric * (10000 + tax_rate_bps) / 10000),9007199254740991)::bigint ELSE discount_minor END;
ALTER TABLE public.invoice_items ADD CONSTRAINT discount_percent_limit CHECK (discount_type <> 'percent' OR discount_input <= 10000);
ALTER TABLE public.settings ADD COLUMN primary_color text NOT NULL DEFAULT '#225b49' CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE public.settings ADD COLUMN accent_color text NOT NULL DEFAULT '#dce9c2' CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$');
CREATE INDEX clients_archive ON public.clients(owner_id, archived_at) WHERE deleted_at IS NULL;
CREATE INDEX invoices_archive ON public.invoices(owner_id, archived_at) WHERE deleted_at IS NULL;

INSERT INTO public.invoice_designs(owner_id, name, design_key)
SELECT u.id, d.name, d.key FROM auth.users u CROSS JOIN (VALUES ('Clean','clean'),('Classic','classic'),('Modern','modern')) d(name,key)
ON CONFLICT (owner_id, design_key) WHERE deleted_at IS NULL DO NOTHING;
CREATE FUNCTION public.seed_invoice_designs() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.invoice_designs(owner_id, name, design_key)
  SELECT NEW.owner_id, d.name, d.key FROM (VALUES ('Clean','clean'),('Classic','classic'),('Modern','modern')) d(name,key)
  ON CONFLICT (owner_id, design_key) WHERE deleted_at IS NULL DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.seed_invoice_designs() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER settings_seed_designs AFTER INSERT ON public.settings FOR EACH ROW EXECUTE FUNCTION public.seed_invoice_designs();

-- i.* gained columns; recreate the invoker view with an explicit current projection.
DROP VIEW public.invoice_balances;
CREATE VIEW public.invoice_balances WITH (security_invoker = true) AS
SELECT i.*, coalesce(p.paid_minor, 0)::bigint AS paid_minor,
 (i.total_minor - coalesce(p.paid_minor, 0))::bigint AS balance_due_minor,
 coalesce(i.status = 'issued' AND i.due_date < (now() AT TIME ZONE 'Asia/Dhaka')::date AND i.total_minor > coalesce(p.paid_minor, 0), false) AS is_overdue,
 CASE WHEN i.status IN ('draft','void') THEN i.status WHEN coalesce(p.paid_minor,0) >= i.total_minor THEN 'paid'
 WHEN i.due_date < (now() AT TIME ZONE 'Asia/Dhaka')::date THEN 'overdue' WHEN coalesce(p.paid_minor,0)>0 THEN 'partial' ELSE 'unpaid' END AS computed_status,
 (coalesce(p.paid_minor,0)>0 AND coalesce(p.paid_minor,0)<i.total_minor) AS is_partial
FROM public.invoices i LEFT JOIN LATERAL (SELECT sum(amount_minor) AS paid_minor FROM public.payments WHERE invoice_id=i.id AND owner_id=i.owner_id AND deleted_at IS NULL) p ON true
WHERE i.deleted_at IS NULL;
REVOKE ALL ON public.invoice_balances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.invoice_balances TO authenticated;
COMMIT;
