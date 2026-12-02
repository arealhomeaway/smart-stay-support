DO $pre$
BEGIN
  IF to_regclass('public.profiles') IS NULL THEN
    RAISE EXCEPTION 'The profiles table is missing.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='preferred_contact_method') THEN
    RAISE EXCEPTION 'The preferred contact field already exists.';
  END IF;
END $pre$;
ALTER TABLE public.profiles ADD COLUMN preferred_contact_method text;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_preferred_contact_method_check CHECK (preferred_contact_method IS NULL OR preferred_contact_method IN ('email', 'phone'));
COMMENT ON COLUMN public.profiles.preferred_contact_method IS 'Optional work contact preference: email or phone. Set only by the profile owner through My account.';
NOTIFY pgrst, 'reload schema';