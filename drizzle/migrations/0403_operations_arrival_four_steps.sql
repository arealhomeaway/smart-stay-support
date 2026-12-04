-- Approved: apply operations-arrival-four-steps. Original package, plus transactional preflight and approval audit.
DO $check$ BEGIN
IF md5(pg_get_functiondef('public.save_arrival_check_step(uuid,text,boolean,boolean)'::regprocedure)) <> '8873de0b2ce9f8ed745e5b7b1f4f014a' OR md5(pg_get_functiondef('public.arrival_check_for_ticket(uuid)'::regprocedure)) <> 'a4126f12eeb159df73f910586c72b23e' OR md5(pg_get_functiondef('private.arrival_check_complete(uuid,uuid,boolean,text,boolean,text,text,text,timestamptz)'::regprocedure)) <> 'd93a5cabfd2ac285cd5e9640028c6571' THEN RAISE EXCEPTION 'Captured functions changed; stop.'; END IF;
IF to_regprocedure('public.complete_arrival_check_steps(uuid)') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='arrival_clean_approved_clears_recheck') THEN RAISE EXCEPTION 'Already applied.'; END IF;
END $check$;
CREATE OR REPLACE FUNCTION public.save_arrival_check_step(_check_id uuid, _step text, _done boolean, _recheck boolean DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $fn$
DECLARE _me uuid := auth.uid(); c public.arrival_checks; t public.tickets; _changed boolean;
BEGIN
  IF _me IS NULL OR NOT (private.has_role(_me, 'admin') OR private.has_role(_me, 'manager') OR private.has_role(_me, 'tech')) THEN
    RAISE EXCEPTION 'Only the operations team can complete an arrival check.';
  END IF;
  -- Retain the former home key for existing callers/history. Only the four current keys count.
  IF _step IS NULL OR _step NOT IN ('clean','lock','work_orders','details','home') OR _done IS NULL THEN RAISE EXCEPTION 'Unknown step.'; END IF;
  SELECT * INTO c FROM public.arrival_checks WHERE id = _check_id FOR UPDATE;
  IF NOT FOUND OR c.status <> 'open' OR c.cleared_at IS NOT NULL THEN RAISE EXCEPTION 'This check is not open.'; END IF;
  SELECT * INTO t FROM public.tickets WHERE id = c.ticket_id FOR UPDATE;
  IF NOT FOUND OR t.archived_at IS NOT NULL THEN RAISE EXCEPTION 'This arrival ticket is not open.'; END IF;
  IF t.assigned_to IS NOT NULL AND t.assigned_to <> _me AND NOT (private.has_role(_me,'admin') OR private.has_role(_me,'manager')) THEN
    RAISE EXCEPTION 'Someone else has this arrival check.';
  END IF;
  _changed := (c.steps -> _step) IS DISTINCT FROM to_jsonb(_done) OR (_recheck IS NOT NULL AND c.recheck_flag IS DISTINCT FROM _recheck);
  PERFORM set_config('resolve.arrival_check_writing', 'on', true);
  UPDATE public.arrival_checks SET steps = steps || jsonb_build_object(_step, _done), recheck_flag = coalesce(_recheck, recheck_flag)
    WHERE id = _check_id RETURNING * INTO c;
  PERFORM set_config('resolve.arrival_check_writing', '', true);
  IF _changed THEN
    INSERT INTO public.ticket_activity(ticket_id, author_id, kind, event_type, body, internal, is_demo)
    VALUES(c.ticket_id, _me, 'note', 'arrival_step_saved', CASE WHEN _recheck IS TRUE THEN 'Recheck reminder set.' ELSE
      CASE WHEN _done THEN 'Checked: ' ELSE 'Unchecked: ' END || CASE _step WHEN 'clean' THEN 'Last clean is closed and approved'
      WHEN 'lock' THEN 'Smart lock ready' WHEN 'work_orders' THEN 'Open maintenance work orders reviewed'
      WHEN 'details' THEN 'Check-in details sent to guest' ELSE 'Home ready' END END, true, coalesce(t.is_demo,false));
  END IF;
  RETURN c.steps;
END $fn$;
CREATE OR REPLACE FUNCTION private.arrival_check_complete(_me uuid, _check uuid, _lock_connected boolean, _lock_note text, _work_orders_reviewed boolean, _outcome text, _issue text, _backup_plan text, _at timestamp with time zone)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private' AS $function$
DECLARE c public.arrival_checks; t record; _result text; _first uuid; _issue_ticket uuid;
  _note text := nullif(btrim(coalesce(_lock_note, '')), ''); _issue_txt text := nullif(btrim(coalesce(_issue, '')), '');
  _plan text := nullif(btrim(coalesce(_backup_plan, '')), ''); _summary text; _priority text;
BEGIN
  IF _me IS NULL OR NOT (private.has_role(_me, 'admin') OR private.has_role(_me, 'manager') OR private.has_role(_me, 'tech')) THEN RAISE EXCEPTION 'Only the operations team can complete an arrival check.'; END IF;
  SELECT * INTO c FROM public.arrival_checks WHERE id = _check FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This arrival check was not found.'; END IF;
  IF c.status <> 'open' OR c.cleared_at IS NOT NULL THEN RAISE EXCEPTION 'This arrival check is already done.'; END IF;
  IF NOT (coalesce(c.steps -> 'clean', 'false'::jsonb) = 'true'::jsonb AND coalesce(c.steps -> 'lock', 'false'::jsonb) = 'true'::jsonb AND coalesce(c.steps -> 'work_orders', 'false'::jsonb) = 'true'::jsonb AND coalesce(c.steps -> 'details', 'false'::jsonb) = 'true'::jsonb) THEN RAISE EXCEPTION 'Check all four arrival steps first.'; END IF;
  IF NOT _lock_connected AND _note IS NULL THEN RAISE EXCEPTION 'Add a short note about the lock.'; END IF;
  IF _work_orders_reviewed IS NOT TRUE THEN RAISE EXCEPTION 'Review the open Breezeway work orders first.'; END IF;
  IF _outcome NOT IN ('ready', 'issue') THEN RAISE EXCEPTION 'Choose ready or issue found.'; END IF;
  IF _outcome = 'issue' AND (_issue_txt IS NULL OR _plan IS NULL) THEN RAISE EXCEPTION 'Say what the issue is and the safe backup plan.'; END IF;
  SELECT id, assigned_to, status, is_demo, property_id INTO t FROM public.tickets WHERE id = c.ticket_id FOR UPDATE;
  IF t.assigned_to IS NOT NULL AND t.assigned_to <> _me AND NOT (private.has_role(_me, 'admin') OR private.has_role(_me, 'manager')) THEN RAISE EXCEPTION 'Someone else has this arrival check.'; END IF;
  IF t.assigned_to IS NULL THEN
    UPDATE public.tickets SET assigned_to = _me, current_action_owner = _me, record_owner = coalesce(record_owner, _me), accountable_owner = coalesce(accountable_owner, _me), assignment_source = 'manual', assignment_note = NULL, acknowledged_at = coalesce(acknowledged_at, _at) WHERE id = c.ticket_id;
    INSERT INTO public.ticket_activity (ticket_id, author_id, kind, event_type, body, internal, is_demo) VALUES (c.ticket_id, _me, 'note', 'claimed', 'Took the arrival check.', true, coalesce(t.is_demo, false));
  END IF;
  _result := CASE WHEN c.result = 'missed' THEN 'missed' WHEN _at <= c.deadline_at THEN 'on_time' WHEN _at < c.check_in_at THEN 'late' ELSE 'missed' END;
  IF _outcome = 'issue' THEN
    _priority := CASE WHEN c.check_in_at - _at <= interval '2 hours' THEN 'p1' ELSE 'p2' END;
    INSERT INTO public.tickets (record_type, title, description, property_id, priority, suggested_priority, status, source_channel, initiator_type, external_source, external_id, reported_at, department_code, functional_role_code, is_demo, guest_in_residence, response_due_at, action_due_at, assigned_to, current_action_owner, record_owner, accountable_owner, assignment_source, acknowledged_at)
    VALUES ('active_task', 'Arrival issue: ' || c.home_label, 'Found on the arrival check. Issue: ' || _issue_txt || ' Backup plan: ' || _plan, t.property_id, _priority, _priority, 'open', 'ownerrez', 'external', 'ownerrez', 'arrival-issue:' || c.ownerrez_booking_id, _at, 'operations', 'po_day', coalesce(t.is_demo, false), false, _at + CASE WHEN _priority = 'p1' THEN interval '3 minutes' ELSE interval '30 minutes' END, _at + CASE WHEN _priority = 'p1' THEN interval '5 minutes' ELSE interval '60 minutes' END, _me, _me, _me, _me, 'manual', _at) RETURNING id INTO _issue_ticket;
    UPDATE public.tickets SET assignment_note = NULL WHERE id = _issue_ticket;
    INSERT INTO public.ticket_activity (ticket_id, author_id, kind, event_type, body, internal, is_demo) VALUES (_issue_ticket, _me, 'note', 'arrival_issue', 'From the arrival check. Backup plan: ' || _plan, true, coalesce(t.is_demo, false));
  END IF;
  PERFORM set_config('resolve.arrival_check_writing', 'on', true);
  UPDATE public.arrival_checks SET status = 'complete', lock_connected = _lock_connected, lock_note = _note, work_orders_reviewed = true, outcome = _outcome, issue_text = _issue_txt, backup_plan = _plan, issue_ticket_id = _issue_ticket, completed_by = _me, completed_at = _at, result = _result, result_at = coalesce(result_at, _at) WHERE id = _check RETURNING * INTO c;
  PERFORM set_config('resolve.arrival_check_writing', '', true);
  _summary := 'Arrival check done. Lock ' || CASE WHEN _lock_connected IS TRUE THEN 'connected' WHEN _lock_connected IS FALSE THEN 'not connected: ' || _note ELSE 'ready checked; connection not reported' END || '. Breezeway work orders reviewed. ' || CASE WHEN _outcome = 'ready' THEN 'Home ready.' ELSE 'Issue: ' || _issue_txt || ' Backup plan: ' || _plan END;
  UPDATE public.tickets SET status = 'closed', resolved_at = _at, resolution_notes = _summary, closure_evidence = _summary, outcome_type = CASE WHEN _outcome = 'ready' THEN 'no_issue_found' ELSE 'resolved' END, closure_qa_result = 'not_required', action_started_at = coalesce(action_started_at, _at), acknowledged_at = coalesce(acknowledged_at, _at) WHERE id = c.ticket_id;
  INSERT INTO public.ticket_activity (ticket_id, author_id, kind, event_type, body, internal, is_demo) VALUES (c.ticket_id, _me, 'note', 'arrival_check_done', _summary, true, coalesce(t.is_demo, false));
  IF c.result_at < _at AND _result = 'missed' THEN
    SELECT id INTO _first FROM public.scorecard_records WHERE kind = 'arrival_check' AND details ->> 'check_id' = c.id::text AND refers_to IS NULL ORDER BY recorded_at LIMIT 1;
    PERFORM private.arrival_check_fact(c.id, 'completed_after_check_in', _first, _at);
  ELSE PERFORM private.arrival_check_fact(c.id, 'result', NULL, _at); END IF;
  RETURN jsonb_build_object('check_id', c.id, 'result', _result, 'issue_ticket_id', _issue_ticket);
END $function$;
CREATE OR REPLACE FUNCTION public.arrival_check_for_ticket(_ticket_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'private' AS $function$
DECLARE _me uuid := auth.uid(); c public.arrival_checks; p record;
BEGIN
  IF _me IS NULL OR NOT (private.has_role(_me, 'admin') OR private.has_role(_me, 'manager') OR private.has_role(_me, 'tech')) THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.arrival_checks WHERE ticket_id = _ticket_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF c.is_test AND NOT public.can_view_export_check(_me) THEN RETURN NULL; END IF;
  SELECT id, access, breezeway_property_id INTO p FROM public.properties WHERE id = c.property_id;
  RETURN jsonb_build_object('id', c.id, 'ticket_id', c.ticket_id, 'home', c.home_label, 'arrival_on', c.arrival_on, 'property_id', c.property_id, 'steps', c.steps, 'recheck_flag', c.recheck_flag, 'four_steps_enabled', true, 'booked_at', (SELECT booked_at FROM public.arrival_reservations WHERE ownerrez_booking_id=c.ownerrez_booking_id), 'check_in_at', c.check_in_at, 'deadline_at', c.deadline_at, 'time_zone', c.time_zone, 'guest_first_name', c.guest_first_name, 'guests', c.guests, 'pets', c.pets, 'owner_stay', c.owner_stay, 'late_booking', c.late_booking, 'is_test', c.is_test, 'status', c.status, 'result', c.result, 'outcome', c.outcome, 'lock_connected', c.lock_connected, 'lock_note', c.lock_note, 'issue_text', c.issue_text, 'backup_plan', c.backup_plan, 'issue_ticket_id', c.issue_ticket_id, 'completed_at', c.completed_at, 'completed_by_name', (SELECT coalesce(full_name, email) FROM public.profiles WHERE id = c.completed_by), 'lock_brand', nullif(btrim(coalesce(p.access ->> 'lock_brand', '')), ''), 'lock_live', CASE WHEN p.access ? 'yale_integration_live' THEN (p.access ->> 'yale_integration_live') ELSE NULL END, 'work_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', w.breezeway_task_id, 'name', w.name, 'department', w.department, 'status', w.status, 'link', coalesce(w.report_url, 'https://app.breezeway.io/task/' || w.breezeway_task_id::text)) ORDER BY w.breezeway_created_at DESC NULLS LAST) FROM public.breezeway_work_orders w WHERE w.property_id = c.property_id AND c.property_id IS NOT NULL AND lower(coalesce(w.status, '')) IN ('created', 'in progress', 'approved') AND coalesce(w.stage, '') NOT IN ('finished', 'deleted')), '[]'::jsonb));
END $function$;
REVOKE ALL ON FUNCTION public.save_arrival_check_step(_check_id uuid, _step text, _done boolean, _recheck boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_arrival_check_step(_check_id uuid, _step text, _done boolean, _recheck boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_arrival_check_step(_check_id uuid, _step text, _done boolean, _recheck boolean) TO service_role;
REVOKE ALL ON FUNCTION public.arrival_check_for_ticket(_ticket_id uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.arrival_check_for_ticket(_ticket_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.arrival_check_for_ticket(_ticket_id uuid) TO service_role;
REVOKE ALL ON FUNCTION private.arrival_check_complete(_me uuid, _check uuid, _lock_connected boolean, _lock_note text, _work_orders_reviewed boolean, _outcome text, _issue text, _backup_plan text, _at timestamp with time zone) FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.complete_arrival_check_steps(_check_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $fn$
BEGIN
  RETURN private.arrival_check_complete(auth.uid(), _check_id, NULL, 'Smart lock ready checked. Connection not reported.', true, 'ready', NULL, NULL, now());
END $fn$;
REVOKE ALL ON FUNCTION public.complete_arrival_check_steps(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_arrival_check_steps(uuid) TO authenticated, service_role;
CREATE OR REPLACE FUNCTION private.arrival_clean_approved_clears_recheck()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, private AS $fn$
DECLARE _latest uuid;
BEGIN
  IF lower(coalesce(NEW.status,'')) <> 'approved' OR NEW.property_id IS NULL THEN RETURN NEW; END IF;
  SELECT id INTO _latest FROM public.breezeway_work_orders WHERE property_id = NEW.property_id AND (lower(coalesce(department,'')) IN ('housekeeping','cleaning') OR (coalesce(name,'') ILIKE '%clean%' AND lower(coalesce(department,'')) <> 'maintenance')) ORDER BY coalesce(scheduled_date::text,breezeway_created_at::text,'') DESC, id DESC LIMIT 1;
  IF _latest IS DISTINCT FROM NEW.id THEN RETURN NEW; END IF;
  PERFORM set_config('resolve.arrival_check_writing', 'on', true);
  WITH cleared AS (UPDATE public.arrival_checks SET recheck_flag=false WHERE property_id=NEW.property_id AND status='open' AND cleared_at IS NULL AND recheck_flag RETURNING ticket_id)
  INSERT INTO public.ticket_activity(ticket_id,kind,event_type,body,internal,is_demo) SELECT c.ticket_id,'note','arrival_recheck_cleared','Most recent clean approved. Recheck reminder cleared.',true,coalesce(t.is_demo,false) FROM cleared c JOIN public.tickets t ON t.id=c.ticket_id;
  PERFORM set_config('resolve.arrival_check_writing', '', true);
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION private.arrival_clean_approved_clears_recheck() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER arrival_clean_approved_clears_recheck AFTER INSERT OR UPDATE OF status ON public.breezeway_work_orders FOR EACH ROW EXECUTE FUNCTION private.arrival_clean_approved_clears_recheck();
INSERT INTO public.audit_log(actor_id,action,entity_type,entity_label,reason,before_value,after_value) VALUES('98bd6696-4018-4965-b645-0471c5ae3925','operations_arrival_four_steps_applied','migration','operations-arrival-four-steps','Approved: apply operations-arrival-four-steps','{"step_hash":"8873de0b2ce9f8ed745e5b7b1f4f014a","reader_hash":"a4126f12eeb159df73f910586c72b23e","close_hash":"d93a5cabfd2ac285cd5e9640028c6571"}'::jsonb,'{"required_steps":["clean","lock","work_orders","details"],"schedules_changed":false,"flags_changed":false,"prior_results_changed":false}'::jsonb);