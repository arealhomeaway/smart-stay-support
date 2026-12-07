SELECT pg_get_functiondef('public.end_my_shift(text,timestamptz,jsonb,boolean,boolean)'::regprocedure) AS definition,proacl::text AS acl FROM pg_proc WHERE oid='public.end_my_shift(text,timestamptz,jsonb,boolean,boolean)'::regprocedure;
-- Must exactly match captured-function.sql and {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}. Stop on drift.
