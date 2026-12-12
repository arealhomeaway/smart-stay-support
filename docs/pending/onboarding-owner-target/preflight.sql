SELECT md5(pg_get_functiondef('public.instantiate_onboarding_v2(uuid,uuid)'::regprocedure)) = '91f5c8d5c9bb58308430f7c4b76c4fe0' original_matches;
SELECT id,owner_type,modules FROM public.onboarding_projects ORDER BY id;
SELECT to_regprocedure('private.plan_owner_target_applies(jsonb,text)') helper;
-- Compare original_hash to the capture before approval/application. Existing snapshots remain untouched.
