BEGIN;
CREATE TABLE public.expenses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 expense_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Dhaka')::date,
 description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 1000),
 category text NOT NULL CHECK(length(btrim(category)) BETWEEN 1 AND 100),
 vendor_name text NOT NULL DEFAULT '' CHECK(length(vendor_name)<=200),
 amount_minor public.money_minor NOT NULL CHECK(amount_minor>0), currency public.currency_code NOT NULL DEFAULT 'BDT',
 method text NOT NULL CHECK(method IN ('cash','bank','bkash','nagad','custom')),
 custom_method_label text,
 receipt_path text,
 CHECK(method<>'custom' OR (custom_method_label IS NOT NULL AND length(btrim(custom_method_label)) BETWEEN 1 AND 100)),
 CHECK(receipt_path IS NULL OR receipt_path ~ ('^' || owner_id::text || '/[0-9a-f-]{36}[.](png|jpg|webp|gif|pdf)$'))
);
CREATE INDEX expenses_owner_date ON public.expenses(owner_id,expense_date) WHERE deleted_at IS NULL;
CREATE INDEX expenses_owner_category ON public.expenses(owner_id,category) WHERE deleted_at IS NULL;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.expenses FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.expenses TO authenticated;
CREATE POLICY expenses_select_own ON public.expenses FOR SELECT TO authenticated USING(owner_id=(SELECT auth.uid()));
CREATE POLICY expenses_insert_own ON public.expenses FOR INSERT TO authenticated WITH CHECK(owner_id=(SELECT auth.uid()));
CREATE POLICY expenses_update_own ON public.expenses FOR UPDATE TO authenticated USING(owner_id=(SELECT auth.uid())) WITH CHECK(owner_id=(SELECT auth.uid()));
CREATE TRIGGER a_guard_record BEFORE UPDATE ON public.expenses FOR EACH ROW EXECUTE FUNCTION public.guard_record();
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('expense-receipts','expense-receipts',false,5242880,ARRAY['image/png','image/jpeg','image/webp','image/gif','application/pdf']);
CREATE POLICY receipts_select_own ON storage.objects FOR SELECT TO authenticated USING(
 bucket_id='expense-receipts' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
);
CREATE POLICY receipts_insert_own ON storage.objects FOR INSERT TO authenticated WITH CHECK(
 bucket_id='expense-receipts' AND name ~ ('^' || (SELECT auth.uid())::text || '/[0-9a-f-]{36}[.](png|jpg|webp|gif|pdf)$')
);
-- Random immutable objects; no UPDATE/DELETE policy. Soft-deleted expenses retain receipts.
COMMIT;
