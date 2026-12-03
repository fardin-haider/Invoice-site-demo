BEGIN;
-- Additive upgrade: no existing amounts, snapshots, numbers or owners are changed.
ALTER TABLE public.payments ADD CONSTRAINT payments_refund_parent UNIQUE(id,owner_id,invoice_id,currency);
CREATE TABLE public.payment_refunds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 payment_id uuid NOT NULL, invoice_id uuid NOT NULL,
 amount_minor public.money_minor NOT NULL CHECK(amount_minor>0),
 currency public.currency_code NOT NULL DEFAULT 'BDT',
 refund_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Dhaka')::date,
 reference text, notes text,
 FOREIGN KEY(payment_id,owner_id,invoice_id,currency) REFERENCES public.payments(id,owner_id,invoice_id,currency)
);
CREATE INDEX refunds_payment ON public.payment_refunds(payment_id) WHERE deleted_at IS NULL;
CREATE INDEX refunds_owner_date ON public.payment_refunds(owner_id,refund_date) WHERE deleted_at IS NULL;
CREATE INDEX payments_owner_date ON public.payments(owner_id,payment_date) WHERE deleted_at IS NULL;
ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_refunds FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.payment_refunds TO authenticated;
CREATE POLICY refunds_select_own ON public.payment_refunds FOR SELECT TO authenticated USING(owner_id=(SELECT auth.uid()));
CREATE POLICY refunds_insert_own ON public.payment_refunds FOR INSERT TO authenticated WITH CHECK(owner_id=(SELECT auth.uid()));
CREATE POLICY refunds_update_own ON public.payment_refunds FOR UPDATE TO authenticated USING(owner_id=(SELECT auth.uid())) WITH CHECK(owner_id=(SELECT auth.uid()));
CREATE TRIGGER a_guard_record BEFORE UPDATE ON public.payment_refunds FOR EACH ROW EXECUTE FUNCTION public.guard_record();

CREATE VIEW public.payment_balances WITH(security_invoker=true) AS
 SELECT p.*,coalesce(r.refunded_minor,0)::bigint AS refunded_minor,
 (p.amount_minor-coalesce(r.refunded_minor,0))::bigint AS net_minor
 FROM public.payments p LEFT JOIN LATERAL (
 SELECT sum(amount_minor) AS refunded_minor FROM public.payment_refunds WHERE payment_id=p.id AND owner_id=p.owner_id AND deleted_at IS NULL
 ) r ON true WHERE p.deleted_at IS NULL;
REVOKE ALL ON public.payment_balances FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.payment_balances TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE inv public.invoices%ROWTYPE; paid numeric; refunded numeric;
BEGIN
 IF auth.uid() IS NULL OR NEW.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Authenticated owner required' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND (NEW.invoice_id IS DISTINCT FROM OLD.invoice_id OR NEW.currency IS DISTINCT FROM OLD.currency) THEN
 RAISE EXCEPTION 'Payment invoice and currency cannot be changed' USING ERRCODE='23514'; END IF;
 -- A real parent UPDATE serializes payment/refund writes and voiding, including repeatable read.
 UPDATE public.invoices SET updated_at=clock_timestamp() WHERE id=NEW.invoice_id AND owner_id=NEW.owner_id RETURNING * INTO inv;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invoice not found or inaccessible' USING ERRCODE='23503'; END IF;
 IF NEW.currency<>inv.currency THEN RAISE EXCEPTION 'Payment currency must match invoice currency' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(amount_minor),0) INTO refunded FROM public.payment_refunds WHERE payment_id=NEW.id AND owner_id=NEW.owner_id AND deleted_at IS NULL;
 IF refunded>0 AND NEW.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'A refunded payment must be retained for its refund history' USING ERRCODE='23514'; END IF;
 IF NEW.amount_minor<refunded THEN RAISE EXCEPTION 'Payment cannot be less than its refunds' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.payment_refunds WHERE payment_id=NEW.id AND deleted_at IS NULL AND refund_date<NEW.payment_date) THEN RAISE EXCEPTION 'Payment date cannot be after a refund' USING ERRCODE='23514'; END IF;
 IF NEW.deleted_at IS NULL THEN
  IF inv.deleted_at IS NOT NULL OR inv.status<>'issued' THEN RAISE EXCEPTION 'Payments require an active issued invoice' USING ERRCODE='23514'; END IF;
  SELECT coalesce(sum(net_minor),0) INTO paid FROM public.payment_balances WHERE invoice_id=NEW.invoice_id AND owner_id=NEW.owner_id AND id<>NEW.id;
  IF NEW.amount_minor-refunded>inv.total_minor-paid THEN RAISE EXCEPTION 'Payment exceeds the invoice balance' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION public.guard_refund() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE inv public.invoices%ROWTYPE; payment public.payments%ROWTYPE; refunded numeric; net_paid numeric; old_amount bigint:=0;
BEGIN
 IF auth.uid() IS NULL OR NEW.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Authenticated owner required' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-ARRAY['deleted_at','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['deleted_at','updated_at']) THEN
   RAISE EXCEPTION 'Refunds are immutable; soft delete an incorrect refund' USING ERRCODE='23514'; END IF;
  IF OLD.deleted_at IS NULL THEN old_amount:=OLD.amount_minor; END IF;
 END IF;
 UPDATE public.invoices SET updated_at=clock_timestamp() WHERE id=NEW.invoice_id AND owner_id=NEW.owner_id RETURNING * INTO inv;
 IF NOT FOUND OR inv.status<>'issued' OR inv.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Refunds require an active issued invoice' USING ERRCODE='23514'; END IF;
 SELECT * INTO payment FROM public.payments WHERE id=NEW.payment_id AND invoice_id=NEW.invoice_id AND owner_id=NEW.owner_id AND currency=NEW.currency AND deleted_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active payment not found' USING ERRCODE='23503'; END IF;
 IF NEW.refund_date<payment.payment_date THEN RAISE EXCEPTION 'Refund date cannot precede payment date' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(amount_minor),0) INTO refunded FROM public.payment_refunds WHERE payment_id=NEW.payment_id AND owner_id=NEW.owner_id AND deleted_at IS NULL AND id<>NEW.id;
 IF NEW.deleted_at IS NULL AND refunded+NEW.amount_minor>payment.amount_minor THEN RAISE EXCEPTION 'Refund exceeds the unrefunded payment amount' USING ERRCODE='23514'; END IF;
 SELECT coalesce(sum(net_minor),0) INTO net_paid FROM public.payment_balances WHERE invoice_id=NEW.invoice_id AND owner_id=NEW.owner_id;
 IF net_paid+old_amount-(CASE WHEN NEW.deleted_at IS NULL THEN NEW.amount_minor ELSE 0 END)>inv.total_minor THEN
 RAISE EXCEPTION 'Removing this refund exceeds the invoice balance' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_refund() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER b_guard_refund BEFORE INSERT OR UPDATE ON public.payment_refunds FOR EACH ROW EXECUTE FUNCTION public.guard_refund();

CREATE OR REPLACE FUNCTION public.guard_invoice() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE paid bigint;
BEGIN
  IF NEW.public_token IS DISTINCT FROM OLD.public_token THEN RAISE EXCEPTION 'Public token is immutable' USING ERRCODE='23514'; END IF;
  IF NEW.invoice_number IS DISTINCT FROM OLD.invoice_number THEN RAISE EXCEPTION 'Invoice numbers are immutable' USING ERRCODE='23514'; END IF;
  IF OLD.status <> 'draft' THEN
    IF (to_jsonb(NEW) - ARRAY['notes','archived_at','updated_at','viewed_at','status']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['notes','archived_at','updated_at','viewed_at','status']) THEN
      RAISE EXCEPTION 'Issued invoices are locked; only notes and archive state may change' USING ERRCODE='23514';
    END IF;
    IF NEW.status<>OLD.status AND NOT(OLD.status='issued' AND NEW.status='void') THEN RAISE EXCEPTION 'Invalid invoice transition' USING ERRCODE='23514'; END IF;
  END IF;
  SELECT coalesce(sum(net_minor),0)::bigint INTO paid FROM public.payment_balances WHERE invoice_id=OLD.id AND owner_id=OLD.owner_id AND deleted_at IS NULL;
  IF NEW.total_minor<paid THEN RAISE EXCEPTION 'Invoice total cannot be less than payments already received' USING ERRCODE='23514'; END IF;
  IF paid>0 AND (NEW.status<>'issued' OR NEW.deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'Net paid must be zero before voiding, deleting, or reverting an invoice' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE VIEW public.invoice_balances WITH (security_invoker = true) AS
SELECT i.*, coalesce(p.paid_minor, 0)::bigint AS paid_minor,
 (i.total_minor - coalesce(p.paid_minor, 0))::bigint AS balance_due_minor,
 coalesce(i.status = 'issued' AND i.due_date < (now() AT TIME ZONE 'Asia/Dhaka')::date AND i.total_minor > coalesce(p.paid_minor, 0), false) AS is_overdue,
 CASE WHEN i.status IN ('draft','void') THEN i.status WHEN coalesce(p.paid_minor,0) >= i.total_minor THEN 'paid'
 WHEN i.due_date < (now() AT TIME ZONE 'Asia/Dhaka')::date THEN 'overdue' WHEN coalesce(p.paid_minor,0)>0 THEN 'partial' ELSE 'unpaid' END AS computed_status,
 (coalesce(p.paid_minor,0)>0 AND coalesce(p.paid_minor,0)<i.total_minor) AS is_partial
FROM public.invoices i LEFT JOIN LATERAL (SELECT sum(net_minor) AS paid_minor FROM public.payment_balances WHERE invoice_id=i.id AND owner_id=i.owner_id AND deleted_at IS NULL) p ON true
WHERE i.deleted_at IS NULL;
REVOKE ALL ON public.invoice_balances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.invoice_balances TO authenticated;

-- Signed history is shared by private and public invoice display. Public serialization below is an allowlist.
CREATE VIEW public.payment_events WITH(security_invoker=true) AS
 SELECT p.id,p.owner_id,p.invoice_id,p.id AS payment_id,p.payment_date AS event_date,p.amount_minor,p.currency,
 p.method,p.custom_method_label,'payment'::text AS kind FROM public.payments p WHERE p.deleted_at IS NULL
 UNION ALL
 SELECT r.id,r.owner_id,r.invoice_id,r.payment_id,r.refund_date,-r.amount_minor,r.currency,
 p.method,p.custom_method_label,'refund'::text FROM public.payment_refunds r JOIN public.payments p ON p.id=r.payment_id AND p.owner_id=r.owner_id
 WHERE r.deleted_at IS NULL AND p.deleted_at IS NULL;
REVOKE ALL ON public.payment_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.payment_events TO authenticated;

CREATE OR REPLACE FUNCTION public.public_invoice_lookup(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE inv public.invoice_balances%ROWTYPE; result jsonb;
BEGIN
 SELECT * INTO inv FROM public.invoice_balances WHERE public_token=p_token AND status IN ('issued','void') AND deleted_at IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE public.invoices SET viewed_at=coalesce(viewed_at,now()) WHERE id=inv.id AND viewed_at IS NULL;
 SELECT jsonb_build_object(
  'invoice_number',inv.invoice_number,'status',inv.status,'computed_status',inv.computed_status,'issue_date',inv.issue_date,'due_date',inv.due_date,'currency',inv.currency,
  'subtotal_minor',inv.subtotal_minor,'discount_minor',inv.discount_minor,'tax_minor',inv.tax_minor,'total_minor',inv.total_minor,'paid_minor',inv.paid_minor,'balance_due_minor',inv.balance_due_minor,
  'design_key',inv.design_key,'notes',inv.notes,'terms',inv.terms,
  'business',jsonb_build_object('business_name',inv.business_snapshot->>'business_name','address',inv.business_snapshot->>'address','phone',inv.business_snapshot->>'phone','email',inv.business_snapshot->>'email','website',inv.business_snapshot->>'website','tax_id',inv.business_snapshot->>'tax_id','primary_color',inv.business_snapshot->>'primary_color','accent_color',inv.business_snapshot->>'accent_color','payment_instructions',inv.business_snapshot->>'payment_instructions'),
  'client',jsonb_build_object('name',inv.client_snapshot->>'name','email',inv.client_snapshot->>'email','phone',inv.client_snapshot->>'phone','address',inv.client_snapshot->>'address'),
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('description',description,'quantity',quantity,'unit',unit,'unit_price_minor',unit_price_minor,'tax_name',tax_name,'tax_rate_bps',tax_rate_bps,'tax_inclusive',tax_inclusive,'subtotal_minor',subtotal_minor,'discount_minor',discount_minor,'tax_minor',tax_minor,'total_minor',total_minor) ORDER BY position) FROM public.invoice_items WHERE invoice_id=inv.id AND owner_id=inv.owner_id AND deleted_at IS NULL),'[]'::jsonb),
  'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('amount_minor',amount_minor,'payment_date',event_date,'method',CASE WHEN method='custom' THEN custom_method_label ELSE method END) ORDER BY event_date,id) FROM public.payment_events WHERE invoice_id=inv.id AND owner_id=inv.owner_id),'[]'::jsonb)
 ) INTO result;
 -- Internal logo_path is removed by the Netlify handler after signing; never returned to the browser as a field.
 RETURN jsonb_build_object('document',result,'logo_path',CASE WHEN inv.business_snapshot->>'logo_path' LIKE inv.owner_id::text || '/%' THEN inv.business_snapshot->>'logo_path' ELSE NULL END);
END $$;
REVOKE ALL ON FUNCTION public.public_invoice_lookup(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_invoice_lookup(text) TO service_role;

COMMIT;
