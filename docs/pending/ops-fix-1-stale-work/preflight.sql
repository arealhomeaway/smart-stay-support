SELECT
 md5(pg_get_functiondef('private.bonus_facts(text,uuid,timestamptz,timestamptz,text,date,date)'::regprocedure)) = '992f4c6bb94df62711ae4a165b434bf4' AS bonus_facts_unchanged,
 (SELECT count(*) FROM public.leads WHERE kind='direct_booking' AND outcome IS NULL AND reply_sent_at IS NULL AND created_at < now()-interval '72 hours' AND NOT is_demo) AS direct_bookings_to_expire,
 (SELECT count(*) FROM public.arrival_checks WHERE status='open' AND cleared_at IS NULL AND NOT is_test AND check_in_at < now()) AS arrival_checks_to_close,
 (SELECT count(*) FROM public.arrival_checks a JOIN public.tickets t ON t.id=a.ticket_id WHERE a.status='open' AND a.cleared_at IS NULL AND NOT a.is_test AND a.check_in_at < now() AND t.status NOT IN ('closed','resolved')) AS arrival_tickets_to_close,
 (SELECT count(*) FROM information_schema.columns WHERE table_name='leads' AND column_name='expired_at') = 0 AS not_yet_applied;
