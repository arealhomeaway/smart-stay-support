ALTER TABLE public.profiles
  ADD COLUMN preferred_contact_method text;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_preferred_contact_method_check
  CHECK (preferred_contact_method IS NULL OR preferred_contact_method IN ('email', 'phone'));

COMMENT ON COLUMN public.profiles.preferred_contact_method IS 'Optional work contact preference: email or phone. Set only by the profile owner through My account.';
