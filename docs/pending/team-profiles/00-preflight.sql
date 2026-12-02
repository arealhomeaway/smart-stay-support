DO $pre$
BEGIN
  IF to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'The profiles table is missing.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='profiles' AND column_name='preferred_contact_method'
  ) THEN
    RAISE EXCEPTION 'The preferred contact field already exists.';
  END IF;
END $pre$;
