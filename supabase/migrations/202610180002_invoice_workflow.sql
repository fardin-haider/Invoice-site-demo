BEGIN;
-- Drafts no longer consume numbers. Existing Phase 1 numbers stay reserved.
DROP TRIGGER b_assign_invoice_number ON public.invoices;
CREATE OR REPLACE FUNCTION public.assign_invoice_number() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE pattern text; next_value bigint; width integer; candidate text; seq_text text;
BEGIN
  IF NEW.status <> 'issued' OR NEW.invoice_number IS NOT NULL THEN RETURN NEW; END IF;
  SELECT invoice_number_pattern INTO pattern FROM public.settings WHERE owner_id=NEW.owner_id AND deleted_at IS NULL;
  pattern := coalesce(pattern,'INV-{YYYY}-{SEQ:5}');
  width := substring(pattern FROM '\{SEQ:([1-9])\}')::integer;
  LOOP
    INSERT INTO private.invoice_counters(owner_id,last_value) VALUES(NEW.owner_id,1)
    ON CONFLICT(owner_id) DO UPDATE SET last_value=private.invoice_counters.last_value+1, updated_at=clock_timestamp()
    RETURNING last_value INTO next_value;
    seq_text:=next_value::text;
    candidate:=replace(pattern,'{YYYY}',to_char(now() AT TIME ZONE 'Asia/Dhaka','YYYY'));
    candidate:=regexp_replace(candidate,'\{SEQ:[1-9]\}',lpad(seq_text,greatest(width,length(seq_text)),'0'));
    EXIT WHEN NOT EXISTS(SELECT 1 FROM public.invoices WHERE owner_id=NEW.owner_id AND invoice_number=candidate);
  END LOOP;
  NEW.invoice_number:=candidate; RETURN NEW;
END $$;
CREATE TRIGGER z_assign_invoice_number BEFORE UPDATE ON public.invoices FOR EACH ROW WHEN(OLD.status='draft' AND NEW.status='issued') EXECUTE FUNCTION public.assign_invoice_number();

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
  SELECT coalesce(sum(amount_minor),0)::bigint INTO paid FROM public.payments WHERE invoice_id=OLD.id AND owner_id=OLD.owner_id AND deleted_at IS NULL;
  IF NEW.total_minor<paid THEN RAISE EXCEPTION 'Invoice total cannot be less than payments already received' USING ERRCODE='23514'; END IF;
  IF paid>0 AND (NEW.status<>'issued' OR NEW.deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'Remove active payments before voiding, deleting, or reverting an invoice' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE FUNCTION public.guard_invoice_item() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE parent public.invoices%ROWTYPE;
BEGIN
  IF TG_OP='UPDATE' AND NEW.invoice_id<>OLD.invoice_id THEN RAISE EXCEPTION 'Item invoice is immutable'; END IF;
  SELECT * INTO parent FROM public.invoices WHERE id=NEW.invoice_id AND owner_id=NEW.owner_id FOR UPDATE;
  IF NOT FOUND OR parent.status<>'draft' OR parent.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Invoice items can only change on active drafts' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_guard_invoice_item BEFORE INSERT OR UPDATE ON public.invoice_items FOR EACH ROW EXECUTE FUNCTION public.guard_invoice_item();
REVOKE ALL ON FUNCTION public.guard_invoice_item() FROM PUBLIC, anon, authenticated;

-- Invoice writes enter through a server-authenticated, transactional RPC. Existing RLS stays enabled.
REVOKE INSERT, UPDATE ON public.invoices, public.invoice_items FROM authenticated;
GRANT UPDATE(notes, archived_at) ON public.invoices TO authenticated;
-- Preserve existing payment safeguards: their timestamp-only parent update needs elevated permission.
ALTER FUNCTION public.guard_payment() SECURITY DEFINER;

CREATE FUNCTION public.save_invoice(p_owner uuid,p_id uuid,p_document jsonb,p_items jsonb,p_issue boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE inv public.invoices%ROWTYPE; customer public.clients%ROWTYPE; business public.settings%ROWTYPE; item jsonb; design uuid;
 subtotal bigint; discount bigint; tax bigint; total bigint; target uuid;
BEGIN
 IF p_owner IS NULL THEN RAISE EXCEPTION 'Owner required'; END IF;
 IF jsonb_typeof(p_items)<>'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Use 1 to 100 line items'; END IF;
 SELECT * INTO business FROM public.settings WHERE owner_id=p_owner AND deleted_at IS NULL FOR SHARE;
 IF NOT FOUND OR length(btrim(business.business_name))=0 THEN RAISE EXCEPTION 'Save business settings first'; END IF;
 SELECT * INTO customer FROM public.clients WHERE id=(p_document->>'client_id')::uuid AND owner_id=p_owner AND deleted_at IS NULL AND archived_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active client'; END IF;
 IF p_id IS NOT NULL THEN
   SELECT * INTO inv FROM public.invoices WHERE id=p_id AND owner_id=p_owner AND deleted_at IS NULL FOR UPDATE;
   IF NOT FOUND OR inv.status<>'draft' THEN RAISE EXCEPTION 'Only your active drafts can be saved or issued'; END IF;
   IF p_document->>'expected_updated_at' IS DISTINCT FROM inv.updated_at::text
      AND (p_document->>'expected_updated_at')::timestamptz IS DISTINCT FROM inv.updated_at THEN RAISE EXCEPTION 'Invoice changed in another tab; reload before saving'; END IF;
 END IF;
 INSERT INTO public.invoice_designs(owner_id,name,design_key)
 VALUES(p_owner,initcap(p_document->>'design_key'),p_document->>'design_key')
 ON CONFLICT(owner_id,design_key) WHERE deleted_at IS NULL DO NOTHING;
 SELECT id INTO design FROM public.invoice_designs WHERE owner_id=p_owner AND design_key=p_document->>'design_key' AND deleted_at IS NULL;
 SELECT sum((x->>'subtotal_minor')::bigint),sum((x->>'discount_minor')::bigint),sum((x->>'tax_minor')::bigint),sum((x->>'total_minor')::bigint)
 INTO subtotal,discount,tax,total FROM jsonb_array_elements(p_items) x;
 IF p_id IS NULL THEN
  INSERT INTO public.invoices(owner_id,client_id,design_id,design_key,issue_date,due_date,currency,subtotal_minor,discount_minor,tax_minor,total_minor,notes,terms)
  VALUES(p_owner,customer.id,design,p_document->>'design_key',(p_document->>'issue_date')::date,(p_document->>'due_date')::date,'BDT',subtotal,discount,tax,total,p_document->>'notes',p_document->>'terms') RETURNING id INTO target;
 ELSE
  target:=p_id;
  UPDATE public.invoices SET client_id=customer.id,design_id=design,design_key=p_document->>'design_key',issue_date=(p_document->>'issue_date')::date,due_date=(p_document->>'due_date')::date,
   subtotal_minor=subtotal,discount_minor=discount,tax_minor=tax,total_minor=total,notes=p_document->>'notes',terms=p_document->>'terms' WHERE id=target;
  UPDATE public.invoice_items SET deleted_at=now() WHERE invoice_id=target AND owner_id=p_owner AND deleted_at IS NULL;
 END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
   IF item->>'product_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.products WHERE id=(item->>'product_id')::uuid AND owner_id=p_owner AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Product unavailable'; END IF;
   IF item->>'tax_rate_id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.tax_rates WHERE id=(item->>'tax_rate_id')::uuid AND owner_id=p_owner AND deleted_at IS NULL AND name=item->>'tax_name' AND rate_bps=(item->>'tax_rate_bps')::integer AND is_inclusive=(item->>'tax_inclusive')::boolean FOR SHARE) THEN RAISE EXCEPTION 'Tax rate changed; reload and try again'; END IF;
   INSERT INTO public.invoice_items(owner_id,invoice_id,product_id,tax_rate_id,position,description,quantity,unit,currency,unit_price_minor,tax_name,tax_rate_bps,tax_inclusive,discount_type,discount_input,subtotal_minor,discount_minor,tax_minor,total_minor)
   VALUES(p_owner,target,(item->>'product_id')::uuid,(item->>'tax_rate_id')::uuid,(item->>'position')::integer,item->>'description',(item->>'quantity')::numeric,item->>'unit','BDT',(item->>'unit_price_minor')::bigint,item->>'tax_name',(item->>'tax_rate_bps')::integer,(item->>'tax_inclusive')::boolean,item->>'discount_type',(item->>'discount_input')::bigint,(item->>'subtotal_minor')::bigint,(item->>'discount_minor')::bigint,(item->>'tax_minor')::bigint,(item->>'total_minor')::bigint);
 END LOOP;
 UPDATE public.invoices SET
 business_snapshot=jsonb_build_object('business_name',business.business_name,'address',business.address,'phone',business.phone,'email',business.email,'website',business.website,'tax_id',business.tax_id,'logo_path',business.logo_path,'primary_color',business.primary_color,'accent_color',business.accent_color,'payment_instructions',business.payment_instructions),
 client_snapshot=jsonb_build_object('name',customer.name,'email',customer.email,'phone',customer.phone,'address',customer.address),status=CASE WHEN p_issue THEN 'issued' ELSE 'draft' END
 WHERE id=target;
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION public.save_invoice(uuid,uuid,jsonb,jsonb,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_invoice(uuid,uuid,jsonb,jsonb,boolean) TO service_role;
CREATE FUNCTION public.void_invoice(p_owner uuid,p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.invoices SET status='void' WHERE id=p_id AND owner_id=p_owner AND status='issued' AND deleted_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Issued invoice not found'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.void_invoice(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.void_invoice(uuid,uuid) TO service_role;

-- Keep historical logos available after Settings changes. No change to bucket privacy.
DROP POLICY logos_delete_own ON storage.objects;
CREATE POLICY logos_delete_own ON storage.objects FOR DELETE TO authenticated USING (
 bucket_id='business-logos' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
 AND NOT EXISTS(SELECT 1 FROM public.invoices i WHERE i.owner_id=(SELECT auth.uid()) AND i.status IN ('issued','void') AND i.business_snapshot->>'logo_path'=name)
);
COMMIT;
