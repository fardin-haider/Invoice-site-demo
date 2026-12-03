BEGIN;
CREATE FUNCTION public.guard_record() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Record identity and ownership cannot be changed' USING ERRCODE = '23514';
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients','products','tax_rates','invoices','invoice_items','payments','invoice_designs','settings','activity_log'] LOOP
    EXECUTE format('CREATE TRIGGER a_guard_record BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.guard_record()', t);
  END LOOP;
END $$;

-- SECURITY DEFINER is used only to reach the unexposed counter. No dynamic SQL.
-- The user ID is checked explicitly; neither a caller-supplied number nor owner is trusted.
CREATE FUNCTION public.assign_invoice_number() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  pattern text; next_value bigint; width integer; candidate text; seq_text text;
BEGIN
  IF auth.uid() IS NULL OR NEW.owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Authenticated owner required' USING ERRCODE = '42501';
  END IF;
  IF NEW.invoice_number IS NOT NULL THEN
    RAISE EXCEPTION 'Omit invoice_number; the database assigns it' USING ERRCODE = '23514';
  END IF;
  SELECT s.invoice_number_pattern INTO pattern FROM public.settings s
    WHERE s.owner_id = NEW.owner_id AND s.deleted_at IS NULL;
  pattern := coalesce(pattern, 'INV-{YYYY}-{SEQ:5}');
  width := substring(pattern FROM '\{SEQ:([1-9])\}')::integer;
  -- UPSERT takes a row lock held until commit. There is one lifetime counter per owner.
  -- Never use MAX(invoice_number) + 1, timestamps, or a browser-side counter.
  LOOP
    INSERT INTO private.invoice_counters(owner_id, last_value) VALUES (NEW.owner_id, 1)
    ON CONFLICT (owner_id) DO UPDATE
      SET last_value = private.invoice_counters.last_value + 1, updated_at = clock_timestamp()
    RETURNING last_value INTO next_value;
    seq_text := next_value::text;
    -- lpad alone would truncate when the sequence grows beyond the chosen width.
    candidate := replace(pattern, '{YYYY}', to_char(now() AT TIME ZONE 'Asia/Dhaka', 'YYYY'));
    candidate := regexp_replace(candidate, '\{SEQ:[1-9]\}', lpad(seq_text, greatest(width, length(seq_text)), '0'));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.invoices WHERE owner_id = NEW.owner_id AND invoice_number = candidate);
    -- Handles collisions caused by changing the pattern; soft-deleted numbers stay reserved.
  END LOOP;
  NEW.invoice_number := candidate;
  RETURN NEW;
END $$;
CREATE TRIGGER b_assign_invoice_number BEFORE INSERT ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.assign_invoice_number();

CREATE FUNCTION public.guard_invoice() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE paid bigint;
BEGIN
  IF NEW.invoice_number IS DISTINCT FROM OLD.invoice_number THEN
    RAISE EXCEPTION 'Invoice numbers are immutable' USING ERRCODE = '23514';
  END IF;
  SELECT coalesce(sum(amount_minor), 0)::bigint INTO paid FROM public.payments
    WHERE invoice_id = OLD.id AND owner_id = OLD.owner_id AND deleted_at IS NULL;
  IF NEW.total_minor < paid THEN
    RAISE EXCEPTION 'Invoice total cannot be less than payments already received' USING ERRCODE = '23514';
  END IF;
  IF paid > 0 AND (NEW.status <> 'issued' OR NEW.deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Remove active payments before voiding, deleting, or reverting an invoice' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_guard_invoice BEFORE UPDATE ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.guard_invoice();

CREATE FUNCTION public.guard_payment() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE inv public.invoices%ROWTYPE; paid bigint;
BEGIN
  IF auth.uid() IS NULL OR NEW.owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Authenticated owner required' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.currency IS DISTINCT FROM OLD.currency) THEN
    RAISE EXCEPTION 'Payment invoice and currency cannot be changed' USING ERRCODE = '23514';
  END IF;
  -- A real parent UPDATE serializes ALL payment inserts/edits/restores/deletes and
  -- invoice-total edits. Stronger isolation levels fail with a serialization error
  -- rather than checking an old balance. The lock is held through transaction commit.
  UPDATE public.invoices SET updated_at = clock_timestamp()
    WHERE id = NEW.invoice_id AND owner_id = NEW.owner_id RETURNING * INTO inv;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found or inaccessible' USING ERRCODE = '23503';
  END IF;
  IF NEW.currency <> inv.currency THEN
    RAISE EXCEPTION 'Payment currency must match invoice currency' USING ERRCODE = '23514';
  END IF;
  IF NEW.deleted_at IS NULL THEN
    IF inv.deleted_at IS NOT NULL OR inv.status <> 'issued' THEN
      RAISE EXCEPTION 'Payments require an active issued invoice' USING ERRCODE = '23514';
    END IF;
    SELECT coalesce(sum(amount_minor), 0)::bigint INTO paid FROM public.payments
      WHERE invoice_id = NEW.invoice_id AND owner_id = NEW.owner_id AND deleted_at IS NULL AND id <> NEW.id;
    IF NEW.amount_minor > inv.total_minor - paid THEN
      RAISE EXCEPTION 'Payment exceeds the invoice balance' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_guard_payment BEFORE INSERT OR UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.guard_payment();

-- Ordinary view, never materialized: balances and settlement states are NOT stored.
-- security_invoker is essential: it preserves each caller's underlying table RLS.
CREATE VIEW public.invoice_balances WITH (security_invoker = true) AS
SELECT i.*,
  coalesce(p.paid_minor, 0)::bigint AS paid_minor,
  (i.total_minor - coalesce(p.paid_minor, 0))::bigint AS balance_due_minor,
  coalesce((i.status = 'issued' AND i.due_date < (now() AT TIME ZONE 'Asia/Dhaka')::date
    AND i.total_minor > coalesce(p.paid_minor, 0)), false) AS is_overdue,
  CASE WHEN i.status IN ('draft', 'void') THEN i.status
       WHEN coalesce(p.paid_minor, 0) >= i.total_minor THEN 'paid'
       WHEN i.due_date < (now() AT TIME ZONE 'Asia/Dhaka')::date THEN 'overdue'
       WHEN coalesce(p.paid_minor, 0) > 0 THEN 'partial'
       ELSE 'unpaid' END AS computed_status,
  (coalesce(p.paid_minor, 0) > 0 AND coalesce(p.paid_minor, 0) < i.total_minor) AS is_partial
FROM public.invoices i
LEFT JOIN LATERAL (
  SELECT sum(amount_minor) AS paid_minor FROM public.payments
  WHERE invoice_id = i.id AND owner_id = i.owner_id AND deleted_at IS NULL
) p ON true
WHERE i.deleted_at IS NULL;

REVOKE ALL ON FUNCTION public.guard_record() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assign_invoice_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_invoice() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_payment() FROM PUBLIC, anon, authenticated;
COMMIT;
