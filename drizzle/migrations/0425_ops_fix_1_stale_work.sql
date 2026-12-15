-- Operations Fix 1 of 3: clear stale work. Additive. Approval: "Approved: apply ops-fix-1-stale-work".
-- 1. Direct Bookings: expiry after 72h with no reply (Operations Supervisor alerted first), Reopen.
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS expired_at timestamptz;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS expiry_alerted_at timestamptz;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS expiry_reopened_at timestamptz;
-- 3. Arrival checks: backlog closed off scorecards.
ALTER TABLE public.arrival_checks ADD COLUMN IF NOT EXISTS scorecard_excluded_at timestamptz;

CREATE OR REPLACE FUNCTION public.direct_booking_expiry_sweep()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _alerted int := 0; _expired int := 0; r record;
BEGIN
  -- Alert first: no reply for 72 hours since arrival or last Reopen.
  FOR r IN SELECT id, coalesce(contact_name, 'A guest') AS who FROM public.leads
     WHERE kind = 'direct_booking' AND outcome IS NULL AND reply_sent_at IS NULL
       AND expired_at IS NULL AND expiry_alerted_at IS NULL
       AND greatest(created_at, coalesce(expiry_reopened_at, created_at)) < now() - interval '72 hours'
  LOOP
    PERFORM public.direct_booking_notify(ARRAY(SELECT public.functional_role_holders('ops_supervisor')),
      'direct_booking_no_reply', 'No reply for 3 days',
      r.who || ' has had no reply for 3 days. Reply now or it closes as Expired, no reply.', r.id);
    UPDATE public.leads SET expiry_alerted_at = now() WHERE id = r.id;
    _alerted := _alerted + 1;
  END LOOP;
  -- Then expire once the alert is no longer live (2 hours) and still no reply.
  UPDATE public.leads SET expired_at = now()
   WHERE kind = 'direct_booking' AND outcome IS NULL AND reply_sent_at IS NULL
     AND expired_at IS NULL AND expiry_alerted_at < now() - interval '2 hours';
  GET DIAGNOSTICS _expired = ROW_COUNT;
  RETURN jsonb_build_object('alerted', _alerted, 'expired', _expired);
END $$;
REVOKE ALL ON FUNCTION public.direct_booking_expiry_sweep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.direct_booking_expiry_sweep() TO service_role;

CREATE OR REPLACE FUNCTION public.reopen_expired_direct_booking(_lead uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid();
BEGIN
  IF _me IS NULL OR NOT (public.has_role(_me, 'admin') OR private.is_director(_me) OR public.is_supervisor(_me)
     OR public.holds_functional_role(_me, 'ops_supervisor') OR public.holds_functional_role(_me, 'director_ops')) THEN
    RAISE EXCEPTION 'Only the Operations Supervisor, Directors and Admin can reopen.';
  END IF;
  UPDATE public.leads SET expired_at = NULL, expiry_alerted_at = NULL, expiry_reopened_at = now()
   WHERE id = _lead AND kind = 'direct_booking' AND expired_at IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'This request is not expired.'; END IF;
  INSERT INTO public.lead_activity (lead_id, actor_id, channel, note)
  VALUES (_lead, _me, 'system', 'Reopened after Expired, no reply.');
END $$;
REVOKE ALL ON FUNCTION public.reopen_expired_direct_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reopen_expired_direct_booking(uuid) TO authenticated;

-- 3. Arrival checks still open 24h after check-in close as Not recorded (forward: counts as not on time, result stays missed).
CREATE OR REPLACE FUNCTION public.arrival_not_recorded_sweep()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _n integer; _reason text := 'Not recorded';
BEGIN
  PERFORM set_config('resolve.arrival_check_writing', 'on', true);
  WITH d AS (
    UPDATE public.arrival_checks
       SET status = 'cancelled', cancelled_at = now(), closed_outside_at = now(),
           closed_outside_reason = _reason, recheck_flag = false,
           result = coalesce(result, 'missed')
     WHERE status = 'open' AND cleared_at IS NULL AND check_in_at < now() - interval '24 hours'
     RETURNING ticket_id)
  , t AS (
    UPDATE public.tickets SET status = 'closed', resolved_at = now(), resolution_notes = _reason,
           closure_evidence = _reason, outcome_type = 'resolved', closure_qa_result = 'not_required'
     WHERE id IN (SELECT ticket_id FROM d) AND status NOT IN ('closed','resolved') RETURNING id)
  , a AS (
    INSERT INTO public.ticket_activity (ticket_id, author_id, kind, event_type, body, internal)
    SELECT id, NULL, 'note', 'arrival_not_recorded', 'Closed as Not recorded. Still open 24 hours after check-in.', true FROM t RETURNING 1)
  SELECT count(*) INTO _n FROM d;
  PERFORM set_config('resolve.arrival_check_writing', '', true);
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.arrival_not_recorded_sweep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.arrival_not_recorded_sweep() TO service_role;

-- Scorecard: backlog marked scorecard_excluded_at never counts. Exact-text patch of private.bonus_facts.
DO $$
DECLARE d text := pg_get_functiondef('private.bonus_facts(text,uuid,timestamptz,timestamptz,text,date,date)'::regprocedure);
  old text := 'c.cleared_at IS NULL AND c.result IN (''on_time'', ''late'', ''missed'')';
BEGIN
  IF md5(d) <> '992f4c6bb94df62711ae4a165b434bf4' THEN RAISE EXCEPTION 'bonus_facts changed since review'; END IF;
  IF position(old in d) = 0 THEN RAISE EXCEPTION 'expected text not found'; END IF;
  EXECUTE replace(d, old, 'c.cleared_at IS NULL AND c.scorecard_excluded_at IS NULL AND c.result IN (''on_time'', ''late'', ''missed'')');
END $$;

-- 4. Team B Old backlog: Supervisors close all at once with one reason.
CREATE OR REPLACE FUNCTION public.close_old_backlog_reviews(_ids uuid[], _reason text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _me uuid := auth.uid(); _n integer;
BEGIN
  IF _me IS NULL OR NOT (public.has_role(_me, 'admin') OR private.is_director(_me) OR public.is_supervisor(_me)
     OR public.holds_functional_role(_me, 'ops_supervisor')) THEN
    RAISE EXCEPTION 'Only the Operations Supervisor, Directors and Admin can do this.';
  END IF;
  IF length(btrim(coalesce(_reason, ''))) < 3 THEN RAISE EXCEPTION 'Add a reason.'; END IF;
  UPDATE public.routine_controls r SET status = 'completed', completed_by = _me, completed_at = now(),
         notes = btrim(coalesce(r.notes || E'\n', '') || 'Reviewed late: ' || btrim(_reason))
   WHERE r.id = ANY(_ids) AND r.kind = 'maintenance_review' AND r.status IN ('due','in_progress')
     AND EXISTS (SELECT 1 FROM public.breezeway_work_orders w
                  WHERE r.event_key = 'bz_maint:' || w.id AND w.finished_at < now() - interval '14 days');
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.close_old_backlog_reviews(uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_old_backlog_reviews(uuid[], text) TO authenticated;

-- One-time runs (approved with this package).
-- 1. Existing Direct Bookings with no reply for 72h: one grouped alert to the Operations Supervisor, then Expired.
DO $$
DECLARE n int; lead1 uuid;
BEGIN
  SELECT count(*), min(id::text)::uuid INTO n, lead1 FROM public.leads
   WHERE kind = 'direct_booking' AND outcome IS NULL AND reply_sent_at IS NULL AND expired_at IS NULL
     AND created_at < now() - interval '72 hours' AND NOT is_demo;
  IF n > 0 THEN
    PERFORM public.direct_booking_notify(ARRAY(SELECT public.functional_role_holders('ops_supervisor')),
      'direct_booking_no_reply', n || ' old requests expired',
      n || ' Direct Booking requests had no reply for over 3 days and are now Expired, no reply. Open Expired to reopen any.', lead1);
    UPDATE public.leads SET expiry_alerted_at = now(), expired_at = now()
     WHERE kind = 'direct_booking' AND outcome IS NULL AND reply_sent_at IS NULL AND expired_at IS NULL
       AND created_at < now() - interval '72 hours' AND NOT is_demo;
  END IF;
END $$;

-- 3. Existing open arrival checks past check-in: Not recorded, not on scorecards.
DO $$
BEGIN
  PERFORM set_config('resolve.arrival_check_writing', 'on', true);
  WITH d AS (
    UPDATE public.arrival_checks
       SET status = 'cancelled', cancelled_at = now(), closed_outside_at = now(),
           closed_outside_reason = 'Not recorded, not on scorecards', recheck_flag = false,
           scorecard_excluded_at = now()
     WHERE status = 'open' AND cleared_at IS NULL AND NOT is_test AND check_in_at < now()
     RETURNING ticket_id)
  , t AS (
    UPDATE public.tickets SET status = 'closed', resolved_at = now(), resolution_notes = 'Not recorded, not on scorecards',
           closure_evidence = 'Not recorded, not on scorecards', outcome_type = 'resolved', closure_qa_result = 'not_required'
     WHERE id IN (SELECT ticket_id FROM d) AND status NOT IN ('closed','resolved') RETURNING id)
  INSERT INTO public.ticket_activity (ticket_id, author_id, kind, event_type, body, internal)
  SELECT id, NULL, 'note', 'arrival_not_recorded', 'Closed as Not recorded in the stale work cleanup. Not on scorecards.', true FROM t;
  PERFORM set_config('resolve.arrival_check_writing', '', true);
END $$;

INSERT INTO public.audit_log (entity_type, action, after_value)
VALUES ('system', 'ops_fix_1_stale_work.applied', jsonb_build_object('package', 'ops-fix-1-stale-work'));
