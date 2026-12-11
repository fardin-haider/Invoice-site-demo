BEGIN;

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
