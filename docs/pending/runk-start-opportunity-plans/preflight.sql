-- Read-only preflight for docs/pending/runk-start-opportunity-plans
-- Expected live hashes on Dec 30, 2026:
-- private.ao_start_home_plan(uuid,uuid,uuid[])             bf5aac2691744274a21054d1e3f8d603
-- private.ao_plan_outcomes(uuid,uuid[])                    8ef4e02e482b160c032abf7077aacba5
-- private.ao_add_plan_card(uuid,uuid,uuid,text,uuid,jsonb,uuid) ec4a414df2be88ff0f3a21e408234e9a
-- private.ao_home_program(uuid)                            abf2f775abbe224bf97cb13f21a5fc36
-- private.ao_home_stage(uuid)                              5de9a1721690100b432657247fcee88d
-- public.notify_owner_of_review()                          6df7443f26c1a836f752b0997205753c

SELECT p.oid::regprocedure AS signature, md5(pg_get_functiondef(p.oid)) AS hash
FROM pg_proc p
WHERE p.oid IN (
  'private.ao_start_home_plan(uuid,uuid,uuid[])'::regprocedure,
  'private.ao_plan_outcomes(uuid,uuid[])'::regprocedure,
  'private.ao_add_plan_card(uuid,uuid,uuid,text,uuid,jsonb,uuid)'::regprocedure,
  'private.ao_home_program(uuid)'::regprocedure,
  'private.ao_home_stage(uuid)'::regprocedure,
  'public.notify_owner_of_review()'::regprocedure
)
ORDER BY 1;

SELECT id, owner_name, status, started_on, is_demo, archived_at
FROM public.owner_programs
WHERE id = 'f33946eb-ccdb-4466-b045-59994f48c1d6';

SELECT
  opp.property_id,
  p.name,
  opp.inclusion_status,
  opp.closing_date,
  s.automated,
  (SELECT count(*)::int FROM public.ao_home_plan_cards c WHERE c.property_id = opp.property_id) AS card_count,
  (SELECT count(*)::int FROM public.owner_reviews r WHERE r.property_id = opp.property_id) AS review_count
FROM public.owner_program_properties opp
JOIN public.properties p ON p.id = opp.property_id
LEFT JOIN public.ao_home_plan_settings s ON s.property_id = opp.property_id
WHERE opp.program_id = 'f33946eb-ccdb-4466-b045-59994f48c1d6'
  AND opp.property_id IN (
    'c74ff185-daaa-4551-9268-2a51a56e81ae',
    'c469d274-9871-40a7-a579-529cbe8d20ac'
  )
ORDER BY opp.closing_date;