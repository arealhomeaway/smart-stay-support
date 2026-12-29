-- Read-only preflight for docs/pending/ao-multi-home-enrollment
-- Expected:
--   1. public.guard_owner_enrollment_activation md5 = 780973c7e5c4fcf38cbd5616f2416e8b
--   2. Runk program f33946eb-ccdb-4466-b045-59994f48c1d6 is active, non-demo, includes 13800 N. Avery Ln. only
--   3. 7408 N 159th East Ave and 6619 S. Aster Ave. are not yet in owner_program_properties and have no ao_home_plan_settings
--   4. Both active_owner_setup_items rows are open

SELECT n.nspname || '.' || p.proname AS fn, md5(pg_get_functiondef(p.oid)) AS md5_hash
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prokind = 'f' AND n.nspname = 'public' AND p.proname = 'guard_owner_enrollment_activation';

SELECT p.id, p.status, p.is_demo, p.owner_record_id, p.started_on, p.ends_on,
       (SELECT count(*)::int FROM public.owner_program_properties opp
        WHERE opp.program_id = p.id AND opp.inclusion_status = 'included' AND opp.archived_at IS NULL) AS included_homes
FROM public.owner_programs p
WHERE p.id = 'f33946eb-ccdb-4466-b045-59994f48c1d6'::uuid;

SELECT h.id, h.name, h.owner_record_id, h.is_demo, h.archived_at, h.planned_closing_on, h.actual_closing_on,
       opp.id AS existing_link_id, s.automated AS existing_plan_setting
FROM public.properties h
LEFT JOIN public.owner_program_properties opp ON opp.property_id = h.id AND opp.program_id = 'f33946eb-ccdb-4466-b045-59994f48c1d6'::uuid
LEFT JOIN public.ao_home_plan_settings s ON s.property_id = h.id
WHERE h.id IN (
  'c74ff185-daaa-4551-9268-2a51a56e81ae'::uuid,
  'c469d274-9871-40a7-a579-529cbe8d20ac'::uuid
)
ORDER BY h.name;

SELECT id, property_id, kind, status, attempts
FROM public.active_owner_setup_items
WHERE id IN (
  '6405e30d-bf16-47a7-9c9b-085770aabffa'::uuid,
  'c11b09a6-718f-48f3-b38d-6997dbf967a5'::uuid
)
ORDER BY id;