BEGIN;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients','products','tax_rates','invoices','invoice_items','payments','invoice_designs','settings','activity_log'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO authenticated', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()))', t || '_select_own', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid()))', t || '_insert_own', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()))', t || '_update_own', t);
    -- Intentionally no DELETE policy/grant. Soft delete uses UPDATE deleted_at.
    -- SELECT includes the owner's deleted records so updates/restores and audits work.
  END LOOP;
END $$;
REVOKE ALL ON public.invoice_balances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.invoice_balances TO authenticated;
REVOKE ALL ON private.invoice_counters FROM PUBLIC, anon, authenticated;
COMMIT;
