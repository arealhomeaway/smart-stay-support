-- automations-list: who may view and change automations, job health reader, one audited switch path.
CREATE OR REPLACE FUNCTION private.can_edit_automations(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, private AS $$
  SELECT _uid IS NOT NULL AND (public.has_role(_uid, 'admin') OR private.is_director(_uid) OR public.is_onboarding_director(_uid))
$$;

CREATE OR REPLACE FUNCTION private.can_view_automations(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, private AS $$
  SELECT private.can_edit_automations(_uid) OR (_uid IS NOT NULL AND private.sc_is_ops_supervisor(_uid))
$$;

-- Scheduled job health: last run and the past 7 days. Read only; no commands or credentials.
CREATE OR REPLACE FUNCTION public.automation_job_health()
RETURNS TABLE(job_name text, schedule text, active boolean, last_start timestamptz, last_status text, last_message text, runs_7d integer, failures_7d integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, private, cron AS $$
BEGIN
  IF NOT private.can_view_automations(auth.uid()) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT j.jobname::text, j.schedule::text, j.active,
         l.start_time, l.status::text, left(l.return_message, 300),
         coalesce(w.runs, 0)::int, coalesce(w.fails, 0)::int
  FROM cron.job j
  LEFT JOIN LATERAL (SELECT d.start_time, d.status, d.return_message FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY d.start_time DESC NULLS LAST LIMIT 1) l ON true
  LEFT JOIN LATERAL (SELECT count(*) runs, count(*) FILTER (WHERE d.status = 'failed') fails FROM cron.job_run_details d WHERE d.jobid = j.jobid AND d.start_time > now() - interval '7 days') w ON true
  ORDER BY j.jobname;
END $$;

-- Switches only Admin may change (email intake, bridge, arrival checks, sends). Directors change all others.
CREATE OR REPLACE FUNCTION private.automation_switch_protected(_key text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT _key = ANY (ARRAY['email_intake','breezeway_bridge','breezeway_outbound','arrival_checks','onboarding_breezeway_send','owner_alerts','internal_work_orders','pid_nightly_sync','quarterly_scheduler'])
$$;

CREATE OR REPLACE FUNCTION public.set_automation_switch(_key text, _enabled boolean, _reason text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $$
DECLARE _uid uuid := auth.uid(); _before boolean; _label text;
BEGIN
  IF NOT private.can_edit_automations(_uid) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  IF private.automation_switch_protected(_key) AND NOT public.has_role(_uid, 'admin') THEN RAISE EXCEPTION 'Only Admin changes this switch' USING ERRCODE = '42501'; END IF;
  SELECT enabled, label INTO _before, _label FROM public.feature_flags WHERE key = _key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown switch' USING ERRCODE = 'P0002'; END IF;
  IF _before = _enabled THEN RETURN _enabled; END IF;
  UPDATE public.feature_flags SET enabled = _enabled, updated_by = _uid WHERE key = _key;
  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_label, reason, before_value, after_value)
  VALUES (_uid, 'automation_switch', 'feature_flag', coalesce(_label, _key), nullif(btrim(coalesce(_reason, '')), ''),
          jsonb_build_object('key', _key, 'enabled', _before), jsonb_build_object('key', _key, 'enabled', _enabled));
  RETURN _enabled;
END $$;

REVOKE ALL ON FUNCTION public.automation_job_health() FROM public, anon;
REVOKE ALL ON FUNCTION public.set_automation_switch(text, boolean, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.automation_job_health() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_automation_switch(text, boolean, text) TO authenticated, service_role;
