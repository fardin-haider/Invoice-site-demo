BEGIN;
-- Apply after 202610190004_phase4a_import.sql. Retain all uploaded branding,
-- including unreferenced/staged logos, just as we already retain receipts.
-- Supabase owns storage.objects; change our policy, not managed table grants.
DROP POLICY logos_delete_own ON storage.objects;
COMMIT;
