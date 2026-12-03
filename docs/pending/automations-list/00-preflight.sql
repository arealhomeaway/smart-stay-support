-- automations-list preflight: new objects absent, sources present.
DO $$
BEGIN
  IF to_regprocedure('public.automation_job_health()') IS NOT NULL THEN RAISE EXCEPTION 'automation_job_health already exists'; END IF;
  IF to_regprocedure('public.set_automation_switch(text,boolean,text)') IS NOT NULL THEN RAISE EXCEPTION 'set_automation_switch already exists'; END IF;
  IF to_regclass('public.feature_flags') IS NULL THEN RAISE EXCEPTION 'feature_flags missing'; END IF;
  IF to_regclass('public.audit_log') IS NULL THEN RAISE EXCEPTION 'audit_log missing'; END IF;
  IF to_regclass('cron.job') IS NULL OR to_regclass('cron.job_run_details') IS NULL THEN RAISE EXCEPTION 'cron tables missing'; END IF;
  IF to_regprocedure('private.is_director(uuid)') IS NULL OR to_regprocedure('public.is_onboarding_director(uuid)') IS NULL OR to_regprocedure('private.sc_is_ops_supervisor(uuid)') IS NULL THEN RAISE EXCEPTION 'role helpers missing'; END IF;
END $$;
