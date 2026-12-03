-- automation-run-history preflight: new objects absent, wrapped functions and role helpers present.
DO $$
BEGIN
  IF to_regclass('public.automation_job_status') IS NOT NULL OR to_regclass('public.automation_job_daily') IS NOT NULL THEN RAISE EXCEPTION 'run tables already exist'; END IF;
  IF to_regprocedure('public.automation_job_health()') IS NOT NULL THEN RAISE EXCEPTION 'automation_job_health already exists'; END IF;
  IF to_regprocedure('private.can_view_automations(uuid)') IS NULL THEN RAISE EXCEPTION 'automations-list switches part missing'; END IF;
  IF to_regprocedure('public.run_arrival_checks()') IS NULL OR to_regprocedure('public.run_ticket_timed_alerts()') IS NULL
     OR to_regprocedure('public.run_handoff_reminders(timestamptz)') IS NULL OR to_regprocedure('private.bonus_sweep(timestamptz)') IS NULL
     OR to_regprocedure('private.mt_sweep(timestamptz)') IS NULL OR to_regprocedure('public.escalate_direct_booking_approvals()') IS NULL
     OR to_regprocedure('public.release_overnight_direct_bookings(timestamptz)') IS NULL OR to_regprocedure('private.nightly_export_missed_check(timestamptz)') IS NULL
  THEN RAISE EXCEPTION 'a scheduled function is missing'; END IF;
END $$;
