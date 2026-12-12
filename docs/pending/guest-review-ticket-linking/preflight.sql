SELECT md5(pg_get_functiondef('public.record_routine_check(jsonb)'::regprocedure)) = '3004790e8e311b1f094cf9902804f54d' original_matches;
SELECT indexname,indexdef FROM pg_indexes WHERE tablename IN ('tickets','routine_controls');
SELECT p.proname,p.proacl FROM pg_proc p WHERE oid='public.record_routine_check(jsonb)'::regprocedure;
SELECT id FROM public.routine_controls WHERE kind='guest_review' AND answers ? 'two_step' AND status='completed' AND NOT (coalesce((answers->'two_step'->>'responded')::boolean,false) AND (follow_up_ticket_id IS NOT NULL OR coalesce((answers->'two_step'->>'no_maintenance')::boolean,false)));
