-- Restores the previous ao_process_clocks body (captured live Dec 11) and re-closes Rachel's card from the audit row.
-- Previous function body: see previous-ao_process_clocks.sql in this folder (run it first).
DO $undo$
DECLARE a record; f text;
BEGIN
  SELECT * INTO a FROM public.audit_log WHERE action='ao_card_reopened' AND entity_id='07ef0c42-afbd-4607-a9b3-b886118bc3af' ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'nothing to undo'; END IF;
  UPDATE public.ao_home_plan_cards SET expired_at=(a.before_value->>'expiredAt')::timestamptz, deadline_at=(a.before_value->>'deadlineAt')::timestamptz,
    reminder_at=(a.before_value->>'reminderAt')::timestamptz, cutoff_at=(a.before_value->>'cutoffAt')::timestamptz,
    reminder_sent_at=(a.before_value->>'reminderSentAt')::timestamptz WHERE id='d9161664-bb36-444f-be5a-ce8b06e2fbc1';
  f:=current_setting('resolve.ao_engine_item_update',true); PERFORM set_config('resolve.ao_engine_item_update','on',true);
  UPDATE public.owner_reviews SET status='closed', closed_at=(a.before_value->>'closedAt')::timestamptz, outcome=a.before_value->>'outcome',
    respond_by=(a.before_value->>'respondBy')::timestamptz, updated_at=now() WHERE id='07ef0c42-afbd-4607-a9b3-b886118bc3af';
  PERFORM set_config('resolve.ao_engine_item_update',coalesce(f,''),true);
END $undo$;
