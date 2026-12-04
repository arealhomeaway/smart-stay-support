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
-- STAGED ONLY. No assignments, clocks, completion rules, data or schedules change.
CREATE FUNCTION private.can_read_operations_arrivals(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, private AS $fn$
 SELECT _user_id IS NOT NULL AND _user_id = auth.uid() AND (
   public.has_role(_user_id,'admin') OR public.has_role(_user_id,'manager')
   OR public.is_director(_user_id) OR public.is_accounting(_user_id)
   OR public.holds_functional_role(_user_id,'ops_supervisor')
   OR (public.has_role(_user_id,'tech') AND EXISTS (
     SELECT 1 FROM public.functional_roles f WHERE f.active AND f.team='guest_experience'
        AND public.holds_functional_role(_user_id,f.code))));
$fn$;
REVOKE ALL ON FUNCTION private.can_read_operations_arrivals(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_operations_arrivals(uuid) TO authenticated, service_role;
ALTER POLICY "Arrival checks by role" ON public.arrival_checks USING (
 CASE WHEN is_test THEN public.can_view_export_check(auth.uid())
 ELSE private.can_read_operations_arrivals(auth.uid()) END);
CREATE OR REPLACE FUNCTION public.arrival_check_for_ticket(_ticket_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
  STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
DECLARE _me uuid := auth.uid(); c public.arrival_checks; p record;
BEGIN
  IF NOT private.can_read_operations_arrivals(_me) THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.arrival_checks WHERE ticket_id = _ticket_id;
  IF NOT FOUND OR c.cleared_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM public.tickets t WHERE t.id=c.ticket_id AND t.archived_at IS NULL) THEN RETURN NULL; END IF;
  IF c.is_test AND NOT public.can_view_export_check(_me) THEN RETURN NULL; END IF;
  SELECT id, access, breezeway_property_id INTO p FROM public.properties WHERE id = c.property_id;
  RETURN jsonb_build_object('id', c.id, 'ticket_id', c.ticket_id, 'home', c.home_label, 'arrival_on', c.arrival_on, 'property_id', c.property_id, 'steps', c.steps, 'recheck_flag', c.recheck_flag, 'four_steps_enabled', true, 'team_a_visibility_enabled', true, 'guest_informed', coalesce((SELECT jsonb_agg(a.external_id ORDER BY a.created_at) FROM public.ticket_activity a WHERE a.ticket_id=c.ticket_id AND a.event_type='arrival_guest_informed' AND a.external_id IS NOT NULL),'[]'::jsonb), 'booked_at', (SELECT booked_at FROM public.arrival_reservations WHERE ownerrez_booking_id=c.ownerrez_booking_id), 'check_in_at', c.check_in_at, 'deadline_at', c.deadline_at, 'time_zone', c.time_zone, 'guest_first_name', c.guest_first_name, 'guests', c.guests, 'pets', c.pets, 'owner_stay', c.owner_stay, 'late_booking', c.late_booking, 'is_test', c.is_test, 'status', c.status, 'result', c.result, 'outcome', c.outcome, 'lock_connected', c.lock_connected, 'lock_note', c.lock_note, 'issue_text', c.issue_text, 'backup_plan', c.backup_plan, 'issue_ticket_id', c.issue_ticket_id, 'completed_at', c.completed_at, 'completed_by_name', (SELECT coalesce(full_name, email) FROM public.profiles WHERE id = c.completed_by), 'lock_brand', nullif(btrim(coalesce(p.access ->> 'lock_brand', '')), ''), 'lock_live', CASE WHEN p.access ? 'yale_integration_live' THEN (p.access ->> 'yale_integration_live') ELSE NULL END, 'work_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', w.breezeway_task_id, 'name', w.name, 'department', w.department, 'status', w.status, 'link', coalesce(w.report_url, 'https://app.breezeway.io/task/' || w.breezeway_task_id::text)) ORDER BY w.breezeway_created_at DESC NULLS LAST) FROM public.breezeway_work_orders w WHERE w.property_id = c.property_id AND c.property_id IS NOT NULL AND lower(coalesce(w.status, '')) IN ('created', 'in progress', 'approved') AND coalesce(w.stage, '') NOT IN ('finished', 'deleted')), '[]'::jsonb));
END $function$
;
REVOKE ALL ON FUNCTION public.arrival_check_for_ticket(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.arrival_check_for_ticket(uuid) TO authenticated, service_role;

CREATE FUNCTION public.operations_arrival_list(_demo boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, private AS $fn$
DECLARE _me uuid := auth.uid(); _day date := (now() AT TIME ZONE 'America/Chicago')::date;
BEGIN
 IF NOT private.can_read_operations_arrivals(_me) THEN RAISE EXCEPTION 'Arrival checks are for Team A and leadership.' USING ERRCODE='42501'; END IF;
 IF _demo IS NULL THEN RAISE EXCEPTION 'Choose the arrival list.'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
   'id',c.id,'ticket_id',c.ticket_id,'home_label',c.home_label,'property_id',c.property_id,
   'arrival_on',c.arrival_on,'check_in_at',c.check_in_at,'steps',c.steps,
   'recheck_flag',c.recheck_flag,'status',c.status,'booked_at',r.booked_at,
   'properties',CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object(
     'name',p.name,'nickname',p.nickname,'address_line1',p.address_line1,'unit',p.unit,
     'city',p.city,'state',p.state,'postal_code',p.postal_code,'ownerrez_property_id',p.ownerrez_property_id) END)
   ORDER BY c.recheck_flag DESC,c.check_in_at,c.id)
  FROM public.arrival_checks c JOIN public.tickets t ON t.id=c.ticket_id
 LEFT JOIN public.arrival_reservations r ON r.ownerrez_booking_id=c.ownerrez_booking_id
 LEFT JOIN public.properties p ON p.id=c.property_id
 WHERE c.cleared_at IS NULL AND t.archived_at IS NULL AND t.is_demo=_demo
   AND (NOT c.is_test OR public.can_view_export_check(_me))
   AND (c.status='open' OR (c.status='complete' AND c.arrival_on>=_day))),'[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.operations_arrival_list(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.operations_arrival_list(boolean) TO authenticated, service_role;
-- Run only with the approved package, in the same transaction.
DO $check$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id='98bd6696-4018-4965-b645-0471c5ae3925' AND role='admin') THEN
   RAISE EXCEPTION 'The approving Admin identity changed.';
 END IF;
END $check$;
INSERT INTO public.audit_log(actor_id,action,entity_type,entity_label,reason,before_value,after_value)
VALUES('98bd6696-4018-4965-b645-0471c5ae3925','operations_arrival_team_a_visibility_applied','migration','operations-arrival-team-a-visibility',
  'Approved: apply operations-arrival-team-a-visibility',
  '{"read_scope":"own/completed arrivals for coordinators","reservation_table_scope":"Admin only"}'::jsonb,
  '{"read_scope":"Team A arrivals with booking-time projection","reservation_table_scope":"Admin only","assignments_changed":false,"clocks_changed":false,"schedules_changed":false,"sending_changed":false}'::jsonb);