BEGIN;
-- Only the Netlify server may execute this function. No public table/view grants are added.
CREATE FUNCTION public.public_invoice_lookup(p_token text) RETURNS jsonb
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
  'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('amount_minor',amount_minor,'payment_date',payment_date,'method',method,'custom_method_label',custom_method_label) ORDER BY payment_date) FROM public.payments WHERE invoice_id=inv.id AND owner_id=inv.owner_id AND deleted_at IS NULL),'[]'::jsonb)
 ) INTO result;
 -- Internal logo_path is removed by the Netlify handler after signing; never returned to the browser as a field.
 RETURN jsonb_build_object('document',result,'logo_path',CASE WHEN inv.business_snapshot->>'logo_path' LIKE inv.owner_id::text || '/%' THEN inv.business_snapshot->>'logo_path' ELSE NULL END);
END $$;
REVOKE ALL ON FUNCTION public.public_invoice_lookup(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_invoice_lookup(text) TO service_role;
COMMIT;
