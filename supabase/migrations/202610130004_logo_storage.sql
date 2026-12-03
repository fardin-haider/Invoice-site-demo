BEGIN;
INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
VALUES ('business-logos', 'business-logos', false, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp']);
-- Storage is a Supabase-managed schema with its own RLS; do not alter its tables.
CREATE POLICY logos_select_own ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'business-logos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY logos_insert_own ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'business-logos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
CREATE POLICY logos_delete_own ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'business-logos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
-- Files use random names and are replaced via a new upload, never overwritten.
-- Deleting obsolete logo files is allowed; business-table rows use soft deletion.
COMMIT;
