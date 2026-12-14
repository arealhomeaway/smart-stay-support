-- Read-only preflight for owner-hours-delete (Emily, Dec 14).
-- Requires: Delete is absent, the existing active-member lock is present, the test program is
-- active/demo, and no application audit exists. Cassidy's totals are a fingerprint only; this
-- package never writes her program.
WITH cassidy AS (
  SELECT count(*) FILTER (WHERE archived_at IS NULL) AS current_entries,
    coalesce(sum(minutes) FILTER (WHERE archived_at IS NULL),0) AS current_minutes
  FROM public.owner_time_entries
  WHERE program_id='9fdad6ba-a752-458f-9ac6-b7a33193607c'
), test_program AS (
  SELECT p.id,p.status,p.is_demo,
    count(e.id) FILTER (WHERE e.archived_at IS NULL) AS current_entries,
    coalesce(sum(e.minutes) FILTER (WHERE e.archived_at IS NULL),0) AS current_minutes
  FROM public.owner_programs p
  LEFT JOIN public.owner_time_entries e ON e.program_id=p.id
  WHERE p.id='e341b2b0-a6cf-40b3-9d1c-ff7584aec196'
  GROUP BY p.id,p.status,p.is_demo
)
SELECT jsonb_build_object(
  'ready',to_regprocedure('public.owner_delete_time_entry(uuid)') IS NULL
    AND to_regprocedure('private.lock_owner_time_program(uuid,uuid,boolean,boolean)') IS NOT NULL
    AND EXISTS(SELECT 1 FROM test_program WHERE status='active' AND is_demo)
    AND NOT EXISTS(SELECT 1 FROM public.audit_log WHERE action='database_package_applied' AND entity_label='owner-hours-delete'),
  'delete_function_exists',to_regprocedure('public.owner_delete_time_entry(uuid)') IS NOT NULL,
  'member_lock_exists',to_regprocedure('private.lock_owner_time_program(uuid,uuid,boolean,boolean)') IS NOT NULL,
  'cassidy',(SELECT row_to_json(c) FROM cassidy c),
  'test_program',(SELECT row_to_json(t) FROM test_program t),
  'package_audit_rows',(SELECT count(*) FROM public.audit_log WHERE action='database_package_applied' AND entity_label='owner-hours-delete')
) AS preflight;
