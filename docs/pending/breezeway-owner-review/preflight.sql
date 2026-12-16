-- READ ONLY. Run before applying breezeway-owner-review.
-- Stops if a live function changed since capture or any new object already exists.

DO $$
DECLARE
  expected record;
  actual text;
BEGIN
  FOR expected IN SELECT * FROM (VALUES
    ('complete_onboarding_from_breezeway','8bdaa51ce9de63cda1ca7894d295f370'),
    ('complete_task_on_work_order_created','67bb2536f72552b624c79f7f906802e0'),
    ('save_onboarding_task_breezeway','d5c78a811c6b7bfa006153ea75480877'),
    ('owner_home_work_orders','3368de1a38b23f4c8efcb4f1bda4b208')
  ) AS checks(name,hash) LOOP
    SELECT md5(pg_get_functiondef(p.oid)) INTO actual
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname=expected.name;
    IF actual IS DISTINCT FROM expected.hash THEN
      RAISE EXCEPTION 'Live function % changed. Recapture and review before applying.', expected.name;
    END IF;
  END LOOP;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname='public' AND tablename IN (
    'breezeway_requirement_captures','breezeway_requirement_answers','breezeway_requirement_photos',
    'breezeway_requirement_mappings','breezeway_work_order_reviews','breezeway_review_attempts',
    'breezeway_owner_publications','breezeway_review_events')) THEN
    RAISE EXCEPTION 'A review table already exists. Inspect it instead of applying again.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
    AND table_name='onboarding_task_breezeway_links'
    AND column_name IN ('requires_breezeway_review','review_reopen_reason','review_reopened_at')) THEN
    RAISE EXCEPTION 'A review link column already exists. Inspect it instead of applying again.';
  END IF;
  IF to_regclass('public.breezeway_work_orders') IS NULL
    OR to_regclass('public.onboarding_task_breezeway_links') IS NULL
    OR to_regclass('public.properties') IS NULL THEN
    RAISE EXCEPTION 'A required live table is missing.';
  END IF;
END $$;

SELECT 'Preflight passed: live definitions match and the staged objects are absent.' AS result;
