BEGIN;

CREATE OR REPLACE FUNCTION private.seed_demo_data(p_owner uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'Asia/Dhaka')::date;
  client_one uuid;
  client_two uuid;
  client_three uuid;
  product_one uuid;
  product_two uuid;
  product_three uuid;
  selected_client uuid;
  selected_product uuid;
  invoice_id uuid;
  payment_id uuid;
  issue_on date;
  due_on date;
  amount bigint;
  paid_amount bigint;
  invoice_kind text;
  method_name text;
  month_index integer;
BEGIN
  IF p_owner IS NULL OR auth.uid() IS DISTINCT FROM p_owner THEN
    RAISE EXCEPTION 'Run the sample seed as its marked guest owner';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = p_owner AND raw_app_meta_data ->> 'demo_data_owner' = 'true'
  ) THEN
    RAISE EXCEPTION 'The selected Auth user is not marked as the sample-data owner';
  END IF;

  DELETE FROM public.payment_refunds WHERE owner_id = p_owner;
  DELETE FROM public.invoice_items WHERE owner_id = p_owner;
  DELETE FROM public.payments WHERE owner_id = p_owner;
  DELETE FROM public.invoices WHERE owner_id = p_owner;
  DELETE FROM public.expenses WHERE owner_id = p_owner;
  DELETE FROM public.clients WHERE owner_id = p_owner;
  DELETE FROM public.products WHERE owner_id = p_owner;
  DELETE FROM public.tax_rates WHERE owner_id = p_owner;
  DELETE FROM public.invoice_designs WHERE owner_id = p_owner;
  DELETE FROM public.settings WHERE owner_id = p_owner;
  DELETE FROM public.activity_log WHERE owner_id = p_owner;
  DELETE FROM private.invoice_counters WHERE owner_id = p_owner;

  INSERT INTO public.settings (
    owner_id, business_name, address, email, tax_id, default_currency,
    default_payment_terms_days, payment_instructions, default_notes, default_terms
  ) VALUES (
    p_owner, 'Sample Goods Co.', '100 Example Road, Dhaka',
    'business@example.invalid', 'SAMPLE-001', 'BDT', 30,
    'Sample payment instructions.', 'Sample invoice notes.',
    'Sample terms. No payment is due.'
  );

  INSERT INTO public.clients (owner_id, name, email, phone, address, notes)
  VALUES (p_owner, 'Jordan Sample', 'jordan@example.invalid', '', '12 Sample Street, Dhaka', 'Fictional customer.')
  RETURNING id INTO client_one;
  INSERT INTO public.clients (owner_id, name, email, phone, address, notes)
  VALUES (p_owner, 'Taylor Example', 'taylor@example.invalid', '', '34 Example Road, Chattogram', 'Fictional customer.')
  RETURNING id INTO client_two;
  INSERT INTO public.clients (owner_id, name, email, phone, address, notes)
  VALUES (p_owner, 'Morgan Test', 'morgan@example.invalid', '', '56 Test Lane, Sylhet', 'Fictional customer.')
  RETURNING id INTO client_three;

  INSERT INTO public.products (owner_id, name, sku, description, unit, unit_price_minor, currency)
  VALUES (p_owner, 'Sample notebook bundle', 'SAMPLE-NOTEBOOK', 'Fictional sample product.', 'bundle', 80000, 'BDT')
  RETURNING id INTO product_one;
  INSERT INTO public.products (owner_id, name, sku, description, unit, unit_price_minor, currency)
  VALUES (p_owner, 'Example desk lamp', 'SAMPLE-LAMP', 'Fictional sample product.', 'piece', 120000, 'BDT')
  RETURNING id INTO product_two;
  INSERT INTO public.products (owner_id, name, sku, description, unit, unit_price_minor, currency)
  VALUES (p_owner, 'Test stationery set', 'SAMPLE-STATIONERY', 'Fictional sample product.', 'set', 65000, 'BDT')
  RETURNING id INTO product_three;

  FOR month_index IN 0..5 LOOP
    issue_on := today - (month_index * 28 + 3);
    amount := CASE month_index
      WHEN 0 THEN 80000
      WHEN 1 THEN 120000
      WHEN 2 THEN 65000
      WHEN 3 THEN 80000
      WHEN 4 THEN 120000
      ELSE 65000
    END;
    selected_client := CASE mod(month_index, 3)
      WHEN 0 THEN client_one
      WHEN 1 THEN client_two
      ELSE client_three
    END;
    selected_product := CASE mod(month_index, 3)
      WHEN 0 THEN product_one
      WHEN 1 THEN product_two
      ELSE product_three
    END;
    invoice_kind := CASE month_index
      WHEN 0 THEN 'paid'
      WHEN 1 THEN 'partial'
      WHEN 2 THEN 'overdue'
      WHEN 3 THEN 'refunded'
      WHEN 4 THEN 'paid'
      ELSE 'partial'
    END;
    due_on := issue_on + CASE
      WHEN invoice_kind = 'partial' OR invoice_kind = 'refunded' THEN 200
      WHEN invoice_kind = 'overdue' THEN 10
      ELSE 30
    END;

    invoice_id := public.save_invoice(
      p_owner,
      NULL,
      jsonb_build_object(
        'client_id', selected_client,
        'design_key', CASE mod(month_index, 3) WHEN 0 THEN 'clean' WHEN 1 THEN 'classic' ELSE 'modern' END,
        'issue_date', issue_on,
        'due_date', due_on,
        'notes', 'Synthetic sample invoice.',
        'terms', 'Sample terms. No payment is due.'
      ),
      jsonb_build_array(jsonb_build_object(
        'position', 0,
        'product_id', selected_product,
        'tax_rate_id', NULL,
        'description', CASE mod(month_index, 3)
          WHEN 0 THEN 'Sample notebook bundle'
          WHEN 1 THEN 'Example desk lamp'
          ELSE 'Test stationery set'
        END,
        'quantity', '1.000',
        'unit', CASE mod(month_index, 3) WHEN 0 THEN 'bundle' WHEN 1 THEN 'piece' ELSE 'set' END,
        'unit_price_minor', amount,
        'tax_name', '',
        'tax_rate_bps', 0,
        'tax_inclusive', false,
        'discount_type', 'fixed',
        'discount_input', 0,
        'subtotal_minor', amount,
        'discount_minor', 0,
        'tax_minor', 0,
        'total_minor', amount
      )),
      true
    );

    paid_amount := CASE invoice_kind
      WHEN 'paid' THEN amount
      WHEN 'partial' THEN amount / 2
      WHEN 'refunded' THEN amount
      ELSE 0
    END;
    IF paid_amount > 0 THEN
      method_name := CASE mod(month_index, 3)
        WHEN 0 THEN 'bkash'
        WHEN 1 THEN 'cash'
        ELSE 'bank'
      END;
      INSERT INTO public.payments (
        owner_id, invoice_id, amount_minor, currency, payment_date, method
      ) VALUES (
        p_owner, invoice_id, paid_amount, 'BDT', issue_on + 5, method_name
      )
      RETURNING id INTO payment_id;
    END IF;
    IF invoice_kind = 'refunded' THEN
      INSERT INTO public.payment_refunds (
        owner_id, payment_id, invoice_id, amount_minor, currency, refund_date
      ) VALUES (
        p_owner, payment_id, invoice_id, amount, 'BDT', issue_on + 12
      );
    END IF;

    INSERT INTO public.expenses (
      owner_id, expense_date, description, category, vendor_name,
      amount_minor, currency, method
    ) VALUES (
      p_owner,
      today - (month_index * 28 + 8),
      CASE mod(month_index, 3)
        WHEN 0 THEN 'Sample office supplies'
        WHEN 1 THEN 'Example delivery cost'
        ELSE 'Test workspace expense'
      END,
      CASE mod(month_index, 3)
        WHEN 0 THEN 'Office supplies'
        WHEN 1 THEN 'Shipping'
        ELSE 'Workspace'
      END,
      CASE mod(month_index, 3)
        WHEN 0 THEN 'Sample Stationers'
        WHEN 1 THEN 'Example Courier'
        ELSE 'Test Workspace'
      END,
      9000 + month_index * 1750,
      'BDT',
      CASE mod(month_index, 3) WHEN 0 THEN 'cash' WHEN 1 THEN 'bank' ELSE 'bkash' END
    );
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.seed_demo_data(uuid) FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  owner_count integer;
  owner_id uuid;
BEGIN
  SELECT count(*)::integer
  INTO owner_count
  FROM auth.users
  WHERE raw_app_meta_data ->> 'demo_data_owner' = 'true';
  IF owner_count <> 1 THEN
    RAISE EXCEPTION 'Mark exactly one dedicated Auth user with app_metadata.demo_data_owner=true';
  END IF;
  SELECT id INTO owner_id
  FROM auth.users
  WHERE raw_app_meta_data ->> 'demo_data_owner' = 'true';
  PERFORM set_config('request.jwt.claim.sub', owner_id::text, true);
  PERFORM private.seed_demo_data(owner_id);
END;
$$;

COMMIT;
