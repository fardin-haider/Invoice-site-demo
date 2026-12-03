BEGIN;
-- Phase 4A only. Apply after 202610190003_reporting.sql. No invoice/counter writes.
ALTER TABLE public.clients ADD COLUMN import_batch_id uuid;
ALTER TABLE public.products ADD COLUMN import_batch_id uuid;
ALTER TABLE public.expenses ADD COLUMN import_batch_id uuid;
CREATE INDEX clients_import_batch ON public.clients(owner_id,import_batch_id) WHERE import_batch_id IS NOT NULL;
CREATE INDEX products_import_batch ON public.products(owner_id,import_batch_id) WHERE import_batch_id IS NOT NULL;
CREATE INDEX expenses_import_batch ON public.expenses(owner_id,import_batch_id) WHERE import_batch_id IS NOT NULL;

CREATE FUNCTION public.guard_import_batch() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.import_batch_id IS DISTINCT FROM OLD.import_batch_id THEN RAISE EXCEPTION 'Import batch cannot be changed'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER b_guard_import_batch BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.guard_import_batch();
CREATE TRIGGER b_guard_import_batch BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.guard_import_batch();
CREATE TRIGGER b_guard_import_batch BEFORE UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.guard_import_batch();
REVOKE ALL ON FUNCTION public.guard_import_batch() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.import_key(value text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT lower(regexp_replace(btrim(coalesce(value,'')), E'[ \\t\\r\\n]+', ' ', 'g'))
$$;
CREATE FUNCTION public.import_phone(value text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE p text := regexp_replace(translate(coalesce(value,''),'০১২৩৪৫৬৭৮৯','0123456789'),'[^0-9]','','g');
BEGIN
 IF left(p,5)='00880' THEN p:=substr(p,3); END IF;
 IF left(p,3)='880' AND length(p)=13 THEN p:='0'||substr(p,4); END IF;
 RETURN p;
END $$;
CREATE FUNCTION public.import_money(value text) RETURNS public.money_minor LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
BEGIN
 IF value IS NULL OR value !~ '^[0-9]+([.][0-9]{1,2})?$' OR length(value)>30 THEN RAISE EXCEPTION 'Money must be a nonnegative decimal with at most two decimal places'; END IF;
 RETURN (value::numeric * 100)::bigint::public.money_minor;
END $$;
REVOKE ALL ON FUNCTION public.import_key(text),public.import_phone(text),public.import_money(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.import_key(text),public.import_phone(text),public.import_money(text) TO authenticated;

CREATE FUNCTION public.import_records(p_kind text,p_rows jsonb,p_batch_id uuid,p_filename text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE owner uuid:=auth.uid(); r jsonb; n integer:=0; new_id uuid; ids uuid[]:='{}'; tax uuid; matches integer; existing public.activity_log%ROWTYPE; currency text; amount public.money_minor;
BEGIN
 IF owner IS NULL THEN RAISE EXCEPTION 'Sign in to import' USING ERRCODE='42501'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('clients','products','expenses') OR p_batch_id IS NULL THEN RAISE EXCEPTION 'Invalid import kind or batch'; END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Expected an array of rows'; END IF;
 IF jsonb_array_length(p_rows) NOT BETWEEN 1 AND 2000 OR octet_length(p_rows::text)>5242880 THEN RAISE EXCEPTION 'Import limit: 2,000 rows and 5 MiB payload'; END IF;
 -- Serialize with ordinary inserts/updates as well as other imports. No new
 -- uniqueness constraint is imposed on legacy data. These locks last one transaction.
 IF p_kind='clients' THEN LOCK TABLE public.clients IN SHARE ROW EXCLUSIVE MODE;
 ELSIF p_kind='products' THEN LOCK TABLE public.products IN SHARE ROW EXCLUSIVE MODE;
 ELSE LOCK TABLE public.expenses IN SHARE ROW EXCLUSIVE MODE; END IF;
 SELECT * INTO existing FROM public.activity_log WHERE id=p_batch_id AND owner_id=owner AND action='data_import' AND deleted_at IS NULL;
 IF FOUND THEN
   IF existing.entity_type<>p_kind OR existing.metadata->>'payload_hash'<>md5(p_rows::text) OR existing.metadata ? 'undone_at' THEN RAISE EXCEPTION 'Batch already used; preview this file again'; END IF;
   RETURN jsonb_build_object('batch_id',p_batch_id,'count',existing.metadata->'count');
 END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  n:=n+1;
  BEGIN
   IF jsonb_typeof(r) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Expected a record'; END IF;
   IF EXISTS(SELECT 1 FROM jsonb_each(r) e WHERE jsonb_typeof(e.value)<>'string') THEN RAISE EXCEPTION 'All import values must be text'; END IF;
   IF p_kind='clients' THEN
    IF length(btrim(coalesce(r->>'name',''))) NOT BETWEEN 1 AND 160 OR length(coalesce(r->>'phone',''))>50 OR length(coalesce(r->>'email',''))>320 OR length(coalesce(r->>'address',''))>1000 OR length(coalesce(r->>'notes',''))>5000 THEN RAISE EXCEPTION 'Invalid client fields or length'; END IF;
    IF coalesce(r->>'email','')<>'' AND r->>'email' !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN RAISE EXCEPTION 'Invalid email'; END IF;
    IF EXISTS(SELECT 1 FROM public.clients c WHERE c.owner_id=owner AND c.deleted_at IS NULL AND
      ((public.import_phone(r->>'phone')<>'' AND public.import_phone(c.phone)=public.import_phone(r->>'phone')) OR
       (public.import_key(r->>'email')<>'' AND public.import_key(c.email)=public.import_key(r->>'email')))) THEN RAISE EXCEPTION 'Duplicate client phone or email'; END IF;
    INSERT INTO public.clients(owner_id,name,email,phone,address,notes,import_batch_id)
    VALUES(owner,btrim(r->>'name'),nullif(r->>'email',''),nullif(r->>'phone',''),nullif(r->>'address',''),nullif(r->>'notes',''),p_batch_id) RETURNING id INTO new_id;
   ELSIF p_kind='products' THEN
    IF length(btrim(coalesce(r->>'name',''))) NOT BETWEEN 1 AND 160 OR length(coalesce(r->>'sku',''))>80 OR length(coalesce(r->>'description',''))>2000 OR length(btrim(coalesce(r->>'unit','piece'))) NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Invalid product fields or length'; END IF;
    IF EXISTS(SELECT 1 FROM public.products p WHERE p.owner_id=owner AND p.deleted_at IS NULL AND
      (public.import_key(p.name)=public.import_key(r->>'name') OR (public.import_key(r->>'sku')<>'' AND public.import_key(p.sku)=public.import_key(r->>'sku')))) THEN RAISE EXCEPTION 'Duplicate product SKU or name'; END IF;
    tax:=NULL;
    IF btrim(coalesce(r->>'tax_rate',''))<>'' THEN
      SELECT count(*),min(t.id::text)::uuid INTO matches,tax FROM (SELECT id FROM public.tax_rates WHERE owner_id=owner AND deleted_at IS NULL AND public.import_key(name)=public.import_key(r->>'tax_rate') FOR SHARE) t;
      IF matches<>1 THEN RAISE EXCEPTION 'Unknown or ambiguous tax rate name'; END IF;
    END IF;
    currency:=coalesce(nullif(r->>'currency',''),'BDT'); amount:=public.import_money(r->>'price');
    INSERT INTO public.products(owner_id,name,sku,description,unit,unit_price_minor,currency,tax_rate_id,import_batch_id)
    VALUES(owner,btrim(r->>'name'),nullif(btrim(r->>'sku'),''),r->>'description',coalesce(r->>'unit','piece'),amount,currency::public.currency_code,tax,p_batch_id) RETURNING id INTO new_id;
   ELSE
    IF coalesce(r->>'expense_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR to_char((r->>'expense_date')::date,'YYYY-MM-DD')<>r->>'expense_date' THEN RAISE EXCEPTION 'Invalid parsed expense date'; END IF;
    currency:=coalesce(nullif(r->>'currency',''),'BDT'); amount:=public.import_money(r->>'amount');
    INSERT INTO public.expenses(owner_id,expense_date,description,category,vendor_name,amount_minor,currency,method,custom_method_label,import_batch_id)
    VALUES(owner,(r->>'expense_date')::date,btrim(r->>'description'),btrim(r->>'category'),coalesce(r->>'vendor_name',''),amount,currency::public.currency_code,r->>'method',nullif(r->>'custom_method_label',''),p_batch_id) RETURNING id INTO new_id;
   END IF;
   ids:=array_append(ids,new_id);
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Row %: %',n+1,SQLERRM;
  END;
 END LOOP;
 INSERT INTO public.activity_log(id,owner_id,action,entity_type,entity_id,metadata)
 VALUES(p_batch_id,owner,'data_import',p_kind,p_batch_id,jsonb_build_object('count',n,'row_ids',to_jsonb(ids),'filename',left(coalesce(p_filename,''),200),'payload_hash',md5(p_rows::text)));
 RETURN jsonb_build_object('batch_id',p_batch_id,'count',n);
END $$;
REVOKE ALL ON FUNCTION public.import_records(text,jsonb,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.import_records(text,jsonb,uuid,text) TO authenticated;

CREATE FUNCTION public.undo_import(p_batch_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE owner uuid:=auth.uid(); batch public.activity_log%ROWTYPE; ids uuid[]; affected integer;
BEGIN
 IF owner IS NULL THEN RAISE EXCEPTION 'Sign in to undo an import' USING ERRCODE='42501'; END IF;
 -- Read kind first; take table lock before log row lock (same order as import).
 SELECT * INTO batch FROM public.activity_log WHERE id=p_batch_id AND owner_id=owner AND action='data_import' AND deleted_at IS NULL;
 IF NOT FOUND OR batch.entity_type NOT IN ('clients','products','expenses') THEN RAISE EXCEPTION 'Import batch not found'; END IF;
 IF batch.entity_type='clients' THEN LOCK TABLE public.clients IN SHARE ROW EXCLUSIVE MODE;
 ELSIF batch.entity_type='products' THEN LOCK TABLE public.products IN SHARE ROW EXCLUSIVE MODE;
 ELSE LOCK TABLE public.expenses IN SHARE ROW EXCLUSIVE MODE; END IF;
 SELECT * INTO batch FROM public.activity_log WHERE id=p_batch_id AND owner_id=owner AND action='data_import' AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Import batch not found'; END IF;
 IF batch.metadata ? 'undone_at' THEN RETURN 0; END IF;
 SELECT array_agg(value::uuid) INTO ids FROM jsonb_array_elements_text(batch.metadata->'row_ids');
 IF batch.entity_type='clients' THEN
  PERFORM 1 FROM public.clients WHERE owner_id=owner AND import_batch_id=p_batch_id AND id=ANY(ids) FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.clients WHERE owner_id=owner AND import_batch_id=p_batch_id AND id=ANY(ids) AND deleted_at IS NULL AND updated_at<>created_at)
    OR EXISTS(SELECT 1 FROM public.invoices WHERE owner_id=owner AND client_id=ANY(ids) AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Cannot undo: imported clients were edited or used by invoices'; END IF;
  UPDATE public.clients SET deleted_at=clock_timestamp() WHERE owner_id=owner AND import_batch_id=p_batch_id AND id=ANY(ids) AND deleted_at IS NULL;
 ELSIF batch.entity_type='products' THEN
  PERFORM 1 FROM public.products WHERE owner_id=owner AND import_batch_id=p_batch_id AND id=ANY(ids) FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.products WHERE owner_id=owner AND import_batch_id=p_batch_id AND id=ANY(ids) AND deleted_at IS NULL AND updated_at<>created_at)
    OR EXISTS(SELECT 1 FROM public.invoice_items WHERE owner_id=owner AND product_id=ANY(ids) AND deleted_at IS NULL) THEN RAISE EXCEPTION 'Cannot undo: imported products were edited or used by invoices'; END IF;
  UPDATE public.products SET deleted_at=clock_timestamp() WHERE owner_id=owner AND import_batch_id=p_batch_id AND id=ANY(ids) AND deleted_at IS NULL;
 ELSE
  PERFORM 1 FROM public.expenses WHERE owner_id=owner AND import_batch_id=p_batch_id AND id=ANY(ids) FOR UPDATE;
  IF EXISTS(SELECT 1 FROM public.expenses WHERE owner_id=owner AND import_batch_id=p_batch_id AND id=ANY(ids) AND deleted_at IS NULL AND updated_at<>created_at) THEN RAISE EXCEPTION 'Cannot undo: imported expenses were edited'; END IF;
  UPDATE public.expenses SET deleted_at=clock_timestamp() WHERE owner_id=owner AND import_batch_id=p_batch_id AND id=ANY(ids) AND deleted_at IS NULL;
 END IF;
 GET DIAGNOSTICS affected=ROW_COUNT;
 UPDATE public.activity_log SET metadata=metadata||jsonb_build_object('undone_at',clock_timestamp()) WHERE id=p_batch_id AND owner_id=owner;
 INSERT INTO public.activity_log(owner_id,action,entity_type,entity_id,metadata) VALUES(owner,'data_import_undo',batch.entity_type,p_batch_id,jsonb_build_object('count',affected,'batch_id',p_batch_id));
 RETURN affected;
END $$;
REVOKE ALL ON FUNCTION public.undo_import(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.undo_import(uuid) TO authenticated;
COMMIT;
