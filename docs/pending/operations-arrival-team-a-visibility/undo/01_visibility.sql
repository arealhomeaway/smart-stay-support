-- Exact captured reader and policy; retained data and history.
CREATE OR REPLACE FUNCTION public.arrival_check_for_ticket(_ticket_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
DECLARE _me uuid := auth.uid(); c public.arrival_checks; p record;
BEGIN
  IF _me IS NULL OR NOT (private.has_role(_me, 'admin') OR private.has_role(_me, 'manager') OR private.has_role(_me, 'tech')) THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.arrival_checks WHERE ticket_id = _ticket_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF c.is_test AND NOT public.can_view_export_check(_me) THEN RETURN NULL; END IF;
  SELECT id, access, breezeway_property_id INTO p FROM public.properties WHERE id = c.property_id;
  RETURN jsonb_build_object('id', c.id, 'ticket_id', c.ticket_id, 'home', c.home_label, 'arrival_on', c.arrival_on, 'property_id', c.property_id, 'steps', c.steps, 'recheck_flag', c.recheck_flag, 'four_steps_enabled', true, 'booked_at', (SELECT booked_at FROM public.arrival_reservations WHERE ownerrez_booking_id=c.ownerrez_booking_id), 'check_in_at', c.check_in_at, 'deadline_at', c.deadline_at, 'time_zone', c.time_zone, 'guest_first_name', c.guest_first_name, 'guests', c.guests, 'pets', c.pets, 'owner_stay', c.owner_stay, 'late_booking', c.late_booking, 'is_test', c.is_test, 'status', c.status, 'result', c.result, 'outcome', c.outcome, 'lock_connected', c.lock_connected, 'lock_note', c.lock_note, 'issue_text', c.issue_text, 'backup_plan', c.backup_plan, 'issue_ticket_id', c.issue_ticket_id, 'completed_at', c.completed_at, 'completed_by_name', (SELECT coalesce(full_name, email) FROM public.profiles WHERE id = c.completed_by), 'lock_brand', nullif(btrim(coalesce(p.access ->> 'lock_brand', '')), ''), 'lock_live', CASE WHEN p.access ? 'yale_integration_live' THEN (p.access ->> 'yale_integration_live') ELSE NULL END, 'work_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', w.breezeway_task_id, 'name', w.name, 'department', w.department, 'status', w.status, 'link', coalesce(w.report_url, 'https://app.breezeway.io/task/' || w.breezeway_task_id::text)) ORDER BY w.breezeway_created_at DESC NULLS LAST) FROM public.breezeway_work_orders w WHERE w.property_id = c.property_id AND c.property_id IS NOT NULL AND lower(coalesce(w.status, '')) IN ('created', 'in progress', 'approved') AND coalesce(w.stage, '') NOT IN ('finished', 'deleted')), '[]'::jsonb));
END $function$
;
REVOKE ALL ON FUNCTION public.arrival_check_for_ticket(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.arrival_check_for_ticket(uuid) TO authenticated, service_role;
ALTER POLICY "Arrival checks by role" ON public.arrival_checks USING (
CASE
    WHEN is_test THEN can_view_export_check(auth.uid())
    ELSE (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'manager'::app_role) OR is_director(auth.uid()) OR is_accounting(auth.uid()) OR holds_functional_role(auth.uid(), 'ops_supervisor'::text) OR (has_role(auth.uid(), 'tech'::app_role) AND ((completed_by = auth.uid()) OR (EXISTS ( SELECT 1
       FROM tickets t
      WHERE ((t.id = arrival_checks.ticket_id) AND (t.assigned_to = auth.uid())))))))
END);
DROP FUNCTION public.operations_arrival_list(boolean);
DROP FUNCTION private.can_read_operations_arrivals(uuid);
