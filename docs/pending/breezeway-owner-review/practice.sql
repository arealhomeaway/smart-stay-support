-- PRACTICE DATABASE ONLY. Never run this as a live-data test.
-- Read-only structural and privilege checks after apply.sql; no Breezeway calls.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND c.relname IN (
      'breezeway_requirement_captures','breezeway_requirement_answers','breezeway_requirement_photos',
      'breezeway_requirement_mappings','breezeway_work_order_reviews','breezeway_review_attempts',
      'breezeway_owner_publications','breezeway_review_events') AND NOT c.relrowsecurity) THEN
    RAISE EXCEPTION 'A Breezeway review table does not have RLS enabled.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.role_table_grants
    WHERE table_schema='public' AND table_name IN (
      'breezeway_requirement_captures','breezeway_requirement_answers','breezeway_requirement_photos',
      'breezeway_requirement_mappings','breezeway_work_order_reviews','breezeway_review_attempts',
      'breezeway_owner_publications','breezeway_review_events')
    AND grantee IN ('anon','authenticated')) THEN
    RAISE EXCEPTION 'A review table has direct client privileges.';
  END IF;
  IF has_function_privilege('authenticated','public.reserve_breezeway_review_action(uuid,uuid,text,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.settle_breezeway_review_attempt(uuid,uuid,text,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.finalize_breezeway_review(uuid,uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.breezeway_mapping_requirements()','EXECUTE') THEN
    RAISE EXCEPTION 'A client can supply or settle a review action directly.';
  END IF;
  IF NOT has_function_privilege('authenticated','public.breezeway_review_queue(jsonb)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.mark_breezeway_review_read(uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'The authenticated queue/read actions are not available.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.onboarding_task_breezeway_links WHERE requires_breezeway_review) THEN
    RAISE EXCEPTION 'Practice starts with a new-review link; use a fresh fixture for new-link tests.';
  END IF;
END $$;

SELECT proname, prosecdef, proconfig
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND proname IN (
  'breezeway_review_scopes','breezeway_review_queue','capture_breezeway_requirements',
  'reserve_breezeway_review_action','settle_breezeway_review_attempt','finalize_breezeway_review',
  'complete_task_on_work_order_created','complete_onboarding_from_breezeway','owner_home_work_orders')
ORDER BY proname;

SELECT 'Practice structural checks passed. External approval/send-back and browser flows still require an isolated integration fixture.' AS result;
