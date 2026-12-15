-- Undo for ops-fix-1-stale-work. Reopens nothing automatically: one-time closes are recorded and can be reviewed
-- (arrival_checks.closed_outside_reason, leads.expired_at). Restores bonus_facts and removes the new functions.
DO $$
DECLARE d text := pg_get_functiondef('private.bonus_facts(text,uuid,timestamptz,timestamptz,text,date,date)'::regprocedure);
BEGIN
  EXECUTE replace(d, 'c.cleared_at IS NULL AND c.scorecard_excluded_at IS NULL AND', 'c.cleared_at IS NULL AND');
  IF md5(pg_get_functiondef('private.bonus_facts(text,uuid,timestamptz,timestamptz,text,date,date)'::regprocedure)) <> '992f4c6bb94df62711ae4a165b434bf4'
  THEN RAISE EXCEPTION 'bonus_facts undo did not restore original'; END IF;
END $$;
DROP FUNCTION IF EXISTS public.direct_booking_expiry_sweep();
DROP FUNCTION IF EXISTS public.reopen_expired_direct_booking(uuid);
DROP FUNCTION IF EXISTS public.arrival_not_recorded_sweep();
DROP FUNCTION IF EXISTS public.close_old_backlog_reviews(uuid[], text);
-- Columns kept (additive); expired requests can be restored with: UPDATE public.leads SET expired_at = NULL, expiry_alerted_at = NULL WHERE expired_at IS NOT NULL;
