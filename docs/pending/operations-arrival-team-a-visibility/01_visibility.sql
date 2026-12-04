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
