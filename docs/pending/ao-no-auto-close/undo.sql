-- Run previous-ao_process_clocks.sql first, then this. Re-closes the 12 cards from their audit rows.
DO $undo$
DECLARE a record; f text; n int := 0;
BEGIN
  f:=current_setting('resolve.ao_engine_item_update',true); PERFORM set_config('resolve.ao_engine_item_update','on',true);
  FOR a IN SELECT * FROM public.audit_log WHERE action='ao_card_reopened' AND reason='Active Owner cards no longer close by themselves.' LOOP
    UPDATE public.ao_home_plan_cards SET expired_at=(a.before_value->>'expiredAt')::timestamptz, deadline_at=(a.before_value->>'deadlineAt')::timestamptz,
      reminder_at=(a.before_value->>'reminderAt')::timestamptz, cutoff_at=(a.before_value->>'cutoffAt')::timestamptz,
      reminder_sent_at=(a.before_value->>'reminderSentAt')::timestamptz WHERE id=(a.before_value->>'planCardId')::uuid;
    UPDATE public.owner_reviews SET status='closed', closed_at=(a.before_value->>'closedAt')::timestamptz, outcome=a.before_value->>'outcome',
      respond_by=(a.before_value->>'respondBy')::timestamptz, updated_at=now() WHERE id=a.entity_id;
    n := n + 1;
  END LOOP;
  PERFORM set_config('resolve.ao_engine_item_update',coalesce(f,''),true);
  IF n <> 12 THEN RAISE EXCEPTION 'undo expected 12, found %', n; END IF;
END $undo$;
