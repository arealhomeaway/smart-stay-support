SELECT pg_get_functiondef('private.breezeway_bridge_apply()'::regprocedure) AS definition,proacl::text AS acl FROM pg_proc WHERE oid='private.breezeway_bridge_apply()'::regprocedure;
-- Compare exactly to captured-function.sql; ACL is NULL (private trigger function). No direct execution grants.
