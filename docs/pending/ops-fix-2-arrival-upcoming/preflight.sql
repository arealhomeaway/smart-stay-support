-- Read only. Every column must be true (count is information).
SELECT
 to_regprocedure('public.operations_arrival_upcoming(boolean)') IS NULL AS not_yet_applied,
 to_regprocedure('private.can_read_operations_arrivals(uuid)') IS NOT NULL AS guard_exists,
 to_regprocedure('private.arrival_check_skip_reason(text,timestamptz,timestamptz)') IS NOT NULL AS eligibility_exists,
 to_regprocedure('private.arrival_check_in_at(date,text,text,text)') IS NOT NULL AS check_in_exists,
 to_regprocedure('private.arrival_home_label(uuid)') IS NOT NULL AS label_exists,
 (SELECT count(*) FROM public.arrival_reservations r WHERE r.arrival_on > (now() AT TIME ZONE 'America/Chicago')::date AND r.arrival_on <= (now() AT TIME ZONE 'America/Chicago')::date + 3 AND NOT r.is_test) AS stored_check_ins_next_3_days;
