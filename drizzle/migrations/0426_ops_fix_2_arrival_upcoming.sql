-- Ops Fix 2 item 1: "Coming up" on the arrival check list.
-- Read only. Adds one reader; changes no table, row, trigger, job, clock or existing function.
-- Lists check-ins in the next 3 days that will get an arrival check, using the same
-- eligibility rule the 6 AM creator uses (private.arrival_check_skip_reason).
CREATE FUNCTION public.operations_arrival_upcoming(_demo boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, private AS $fn$
DECLARE _me uuid := auth.uid(); _day date := (now() AT TIME ZONE 'America/Chicago')::date;
BEGIN
 IF NOT private.can_read_operations_arrivals(_me) THEN RAISE EXCEPTION 'Arrival checks are for Team A and leadership.' USING ERRCODE='42501'; END IF;
 -- Demo view has no coming check-ins: bookings are stored for real homes only.
 IF _demo IS DISTINCT FROM false THEN RETURN '[]'::jsonb; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object(
   'id',x.ownerrez_booking_id,'ticket_id',NULL,'home_label',private.arrival_home_label(x.property_id),
   'property_id',x.property_id,'arrival_on',x.arrival_on,'check_in_at',x.ci,
   'deadline_at',x.ci - interval '2 hours','booked_at',x.booked_at,
   'properties',jsonb_build_object(
     'name',x.name,'nickname',x.nickname,'address_line1',x.address_line1,'unit',x.unit,
     'city',x.city,'state',x.state,'postal_code',x.postal_code,'ownerrez_property_id',x.ownerrez_property_id))
   ORDER BY x.ci, x.ownerrez_booking_id)
  FROM (SELECT r.ownerrez_booking_id, r.property_id, r.arrival_on, r.booked_at,
          private.arrival_check_in_at(r.arrival_on, r.check_in_time, p.check_in_time, p.time_zone) AS ci,
          p.name, p.nickname, p.address_line1, p.unit, p.city, p.state, p.postal_code, p.ownerrez_property_id
        FROM public.arrival_reservations r JOIN public.properties p ON p.id = r.property_id
        WHERE r.arrival_on > _day AND r.arrival_on <= _day + 3 AND NOT r.is_test
          AND NOT EXISTS (SELECT 1 FROM public.arrival_checks c WHERE c.ownerrez_booking_id = r.ownerrez_booking_id)) x
  WHERE private.arrival_check_skip_reason(x.ownerrez_booking_id, x.ci, x.ci - interval '3 hours') IS NULL),'[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.operations_arrival_upcoming(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.operations_arrival_upcoming(boolean) TO authenticated, service_role;
INSERT INTO public.audit_log (action, entity_type, entity_label, reason, after_value)
VALUES ('ops_fix_2_arrival_upcoming.apply', 'system', 'operations_arrival_upcoming', 'Ops Fix 2: Coming up reader for arrival checks', jsonb_build_object('adds','public.operations_arrival_upcoming(boolean)','data_changed',false));
