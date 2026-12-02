DO $pre$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='onboarding_template_tasks' AND column_name='holds_step_ids') THEN
    RAISE EXCEPTION 'The holds column already exists.';
  END IF;
  IF to_regprocedure('public.onboarding_owner_holds(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'An owner hold function already exists.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='onboarding_tasks' AND column_name='exception_reason') THEN
    RAISE EXCEPTION 'The existing Authorised exception fields are missing.';
  END IF;
END $pre$;
