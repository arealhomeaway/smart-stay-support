-- Run only with the approved package, in the same transaction.
DO $check$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id='98bd6696-4018-4965-b645-0471c5ae3925' AND role='admin') THEN
   RAISE EXCEPTION 'The approving Admin identity changed.';
 END IF;
END $check$;
INSERT INTO public.audit_log(actor_id,action,entity_type,entity_label,reason,before_value,after_value)
VALUES('98bd6696-4018-4965-b645-0471c5ae3925','operations_arrival_team_a_visibility_applied','migration','operations-arrival-team-a-visibility',
 'Approved: apply operations-arrival-team-a-visibility',
 '{"read_scope":"own/completed arrivals for coordinators","reservation_table_scope":"Admin only"}'::jsonb,
 '{"read_scope":"Team A arrivals with booking-time projection","reservation_table_scope":"Admin only","assignments_changed":false,"clocks_changed":false,"schedules_changed":false,"sending_changed":false}'::jsonb);