-- Expect: 0 existing weather_watch tables, 0 existing weather_watch functions, audit_log present.
SELECT (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'weather_watch_%') AS existing_tables,
       (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname LIKE 'weather_watch_%') AS existing_functions,
       to_regclass('public.audit_log') IS NOT NULL AS audit_log_present;
