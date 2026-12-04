-- Read only: exact current reader/helpers/ACLs/policy drift.
DO $check$ BEGIN
 IF md5(pg_get_functiondef('public.holds_functional_role(uuid,text)'::regprocedure)) <> 'f36bf69eb4f7d39fcebc688a451f8b14' THEN RAISE EXCEPTION 'Captured holds_functional_role changed.'; END IF;
 IF (SELECT array_agg(coalesce(r.rolname,'PUBLIC')||':'||a.privilege_type||':'||a.is_grantable::text ORDER BY coalesce(r.rolname,'PUBLIC')) FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a LEFT JOIN pg_roles r ON r.oid=a.grantee WHERE p.oid='public.holds_functional_role(uuid,text)'::regprocedure) IS DISTINCT FROM ARRAY['authenticated:EXECUTE:false','postgres:EXECUTE:false','service_role:EXECUTE:false'] THEN RAISE EXCEPTION 'Captured holds_functional_role grants changed.'; END IF;
 IF md5(pg_get_functiondef('public.can_view_export_check(uuid)'::regprocedure)) <> '6f42124fd17e17cc071e9a3032b70e18' THEN RAISE EXCEPTION 'Captured can_view_export_check changed.'; END IF;
 IF (SELECT array_agg(coalesce(r.rolname,'PUBLIC')||':'||a.privilege_type||':'||a.is_grantable::text ORDER BY coalesce(r.rolname,'PUBLIC')) FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a LEFT JOIN pg_roles r ON r.oid=a.grantee WHERE p.oid='public.can_view_export_check(uuid)'::regprocedure) IS DISTINCT FROM ARRAY['authenticated:EXECUTE:false','postgres:EXECUTE:false','service_role:EXECUTE:false'] THEN RAISE EXCEPTION 'Captured can_view_export_check grants changed.'; END IF;
 IF md5(pg_get_functiondef('public.arrival_check_for_ticket(uuid)'::regprocedure)) <> 'e5e0180f181475ec38333ac541bb07b1' THEN RAISE EXCEPTION 'Captured arrival_check_for_ticket changed.'; END IF;
 IF (SELECT array_agg(coalesce(r.rolname,'PUBLIC')||':'||a.privilege_type||':'||a.is_grantable::text ORDER BY coalesce(r.rolname,'PUBLIC')) FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a LEFT JOIN pg_roles r ON r.oid=a.grantee WHERE p.oid='public.arrival_check_for_ticket(uuid)'::regprocedure) IS DISTINCT FROM ARRAY['authenticated:EXECUTE:false','postgres:EXECUTE:false','service_role:EXECUTE:false'] THEN RAISE EXCEPTION 'Captured arrival_check_for_ticket grants changed.'; END IF;
 IF (SELECT qual FROM pg_policies WHERE schemaname='public' AND tablename='arrival_checks' AND policyname='Arrival checks by role') IS DISTINCT FROM $policy$
CASE
    WHEN is_test THEN can_view_export_check(auth.uid())
    ELSE (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_director(auth.uid()) OR is_accounting(auth.uid()) OR holds_functional_role(auth.uid(), 'ops_supervisor'::text) OR (has_role(auth.uid(), 'tech'::app_role) AND ((completed_by = auth.uid()) OR (EXISTS ( SELECT 1
       FROM tickets t
      WHERE ((t.id = arrival_checks.ticket_id) AND (t.assigned_to = auth.uid())))))))
END$policy$ THEN RAISE EXCEPTION 'Arrival read policy changed.'; END IF;
 IF to_regprocedure('private.can_read_operations_arrivals(uuid)') IS NOT NULL OR to_regprocedure('public.operations_arrival_list(boolean)') IS NOT NULL THEN RAISE EXCEPTION 'Visibility package already present.'; END IF;
END $check$;
SELECT status,count(*) FROM public.arrival_checks GROUP BY status;
