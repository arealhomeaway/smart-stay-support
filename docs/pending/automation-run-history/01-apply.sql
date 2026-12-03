-- automation-run-history: one run record per scheduled job, a reader for the Logic and Automations page,
-- and the seven database-only jobs wrapped so each run is recorded. Schedules (timing) are unchanged;
-- each job still calls exactly the same functions in the same order.

CREATE TABLE public.automation_job_status (
  job_name text PRIMARY KEY,
  last_start timestamptz NOT NULL,
  last_finish timestamptz,
  last_status text NOT NULL CHECK (last_status IN ('succeeded','failed')),
  last_message text,
  last_failure_at timestamptz,
  last_failure_message text
);
CREATE TABLE public.automation_job_daily (
  job_name text NOT NULL,
  day date NOT NULL,
  runs integer NOT NULL DEFAULT 0,
  failures integer NOT NULL DEFAULT 0,
  PRIMARY KEY (job_name, day)
);
GRANT ALL ON public.automation_job_status TO service_role;
GRANT ALL ON public.automation_job_daily TO service_role;
ALTER TABLE public.automation_job_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_job_daily ENABLE ROW LEVEL SECURITY;
-- No policies: read only through automation_job_health(); written only by the recorder.

CREATE OR REPLACE FUNCTION private.record_job_run(_job text, _ok boolean, _message text, _started timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE _msg text := left(nullif(btrim(coalesce(_message, '')), ''), 300);
BEGIN
  INSERT INTO public.automation_job_status AS s (job_name, last_start, last_finish, last_status, last_message, last_failure_at, last_failure_message)
  VALUES (_job, _started, clock_timestamp(), CASE WHEN _ok THEN 'succeeded' ELSE 'failed' END, _msg,
          CASE WHEN _ok THEN NULL ELSE _started END, CASE WHEN _ok THEN NULL ELSE _msg END)
  ON CONFLICT (job_name) DO UPDATE SET last_start = EXCLUDED.last_start, last_finish = EXCLUDED.last_finish,
    last_status = EXCLUDED.last_status, last_message = EXCLUDED.last_message,
    last_failure_at = coalesce(EXCLUDED.last_failure_at, s.last_failure_at),
    last_failure_message = coalesce(EXCLUDED.last_failure_message, s.last_failure_message);
  INSERT INTO public.automation_job_daily AS d (job_name, day, runs, failures)
  VALUES (_job, (_started AT TIME ZONE 'UTC')::date, 1, CASE WHEN _ok THEN 0 ELSE 1 END)
  ON CONFLICT (job_name, day) DO UPDATE SET runs = d.runs + 1, failures = d.failures + EXCLUDED.failures;
END $$;

-- Called by the app's scheduled routes (server only).
CREATE OR REPLACE FUNCTION public.record_job_run(_job text, _ok boolean, _message text DEFAULT NULL, _started timestamptz DEFAULT now())
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, private AS $$
  SELECT private.record_job_run(_job, _ok, _message, _started)
$$;
REVOKE ALL ON FUNCTION public.record_job_run(text, boolean, text, timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_job_run(text, boolean, text, timestamptz) TO service_role;

-- Runs a database job's statements in order and records the run. A failure is recorded,
-- and that run's work is rolled back exactly as before.
CREATE OR REPLACE FUNCTION private.run_logged(_job text, _statements text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE _started timestamptz := clock_timestamp(); _s text; _err text;
BEGIN
  BEGIN
    FOREACH _s IN ARRAY _statements LOOP EXECUTE _s; END LOOP;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS _err = MESSAGE_TEXT;
    PERFORM private.record_job_run(_job, false, _err, _started);
    RETURN;
  END;
  PERFORM private.record_job_run(_job, true, NULL, _started);
END $$;
REVOKE ALL ON FUNCTION private.run_logged(text, text[]) FROM public, anon, authenticated;

-- Reader for the page: last run, last 7 days, Broken when the last run failed.
CREATE OR REPLACE FUNCTION public.automation_job_health()
RETURNS TABLE(job_name text, schedule text, active boolean, last_start timestamptz, last_status text, last_message text, runs_7d integer, failures_7d integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, private AS $$
BEGIN
  IF NOT private.can_view_automations(auth.uid()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT s.job_name, ''::text, true, s.last_start, s.last_status, s.last_message,
         coalesce(w.runs, 0)::int, coalesce(w.fails, 0)::int
  FROM public.automation_job_status s
  LEFT JOIN LATERAL (SELECT sum(d.runs) runs, sum(d.failures) fails FROM public.automation_job_daily d
                     WHERE d.job_name = s.job_name AND d.day > (now() AT TIME ZONE 'UTC')::date - 7) w ON true
  ORDER BY s.job_name;
END $$;
REVOKE ALL ON FUNCTION public.automation_job_health() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.automation_job_health() TO authenticated, service_role;

-- Same names and timing as today (read from the live schedule list Dec 3, 2026); only the command is wrapped.
SELECT cron.schedule('arrival-checks', '* * * * *', $$SELECT private.run_logged('arrival-checks', ARRAY['SELECT public.run_arrival_checks()'])$$);
SELECT cron.schedule('ticket-timed-alerts', '* * * * *', $$SELECT private.run_logged('ticket-timed-alerts', ARRAY['SELECT public.run_ticket_timed_alerts()'])$$);
SELECT cron.schedule('handoff-reminders', '0 13,14 * * *', $$SELECT private.run_logged('handoff-reminders', ARRAY['SELECT public.run_handoff_reminders()'])$$);
SELECT cron.schedule('bonus-periods', '17 * * * *', $$SELECT private.run_logged('bonus-periods', ARRAY['SELECT private.bonus_sweep(now())'])$$);
SELECT cron.schedule('team-records-draw', '5 11,12 * * 1', $$SELECT private.run_logged('team-records-draw', ARRAY['SELECT private.mt_sweep(now())'])$$);
SELECT cron.schedule('direct-booking-approval-escalation', '20 seconds', $$SELECT private.run_logged('direct-booking-approval-escalation', ARRAY['SELECT public.escalate_direct_booking_approvals()', 'SELECT public.release_overnight_direct_bookings()'])$$);
SELECT cron.schedule('nightly-export-missed-check', '15 10-13 * * *', $$SELECT private.run_logged('nightly-export-missed-check', ARRAY['SELECT private.nightly_export_missed_check()'])$$);
