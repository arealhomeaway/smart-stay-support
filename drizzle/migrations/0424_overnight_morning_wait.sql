-- Help #89 (Emily, Dec 14 2026): overnight Today (p2) and Routine (p3) tickets wait unassigned
-- for the morning shift instead of going to on call or the Operations Supervisor.
-- Right now (p1) is unchanged. Additive: auto_assign_ticket and ticket_route_at are untouched.

CREATE OR REPLACE FUNCTION public.ticket_overnight_at(_at timestamptz DEFAULT now())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce((
    SELECT CASE
      WHEN c.after_hours_start_minute IS NULL OR c.after_hours_end_minute IS NULL THEN false
      WHEN c.after_hours_start_minute > c.after_hours_end_minute
        THEN m >= c.after_hours_start_minute OR m < c.after_hours_end_minute
      ELSE m >= c.after_hours_start_minute AND m < c.after_hours_end_minute END
    FROM public.coverage_config c,
         LATERAL (SELECT (extract(hour FROM _at AT TIME ZONE coalesce(c.timezone, 'America/Chicago'))::int * 60
                        + extract(minute FROM _at AT TIME ZONE coalesce(c.timezone, 'America/Chicago'))::int) AS m) x
    LIMIT 1), false)
$$;

CREATE OR REPLACE FUNCTION public.ticket_morning_wait()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status IN ('resolved', 'closed')
     OR NEW.priority NOT IN ('p2', 'p3')
     OR lower(coalesce(NEW.external_source, '')) = 'notion'
     OR coalesce(NEW.assignment_source, 'automatic') <> 'automatic'
     OR coalesce(NEW.assignment_note, '') LIKE 'Not sent to anyone: who owns%'
     OR NOT public.ticket_overnight_at(now()) THEN
    RETURN NEW;
  END IF;
  -- A coordinator actually working right now keeps it.
  IF NEW.assigned_to IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.coordinators_on_shift(now()) s WHERE s.user_id = NEW.assigned_to) THEN
    RETURN NEW;
  END IF;
  NEW.assigned_to := NULL;
  NEW.current_action_owner := NULL;
  NEW.assignment_source := 'morning_wait';
  NEW.assignment_note := 'Came in overnight. Waiting for the morning shift.';
  RETURN NEW;
END $$;

-- Fires after tickets_auto_assign (same timing, name order).
CREATE TRIGGER tickets_morning_wait BEFORE INSERT ON public.tickets
FOR EACH ROW WHEN (current_setting('resolve.import_quiet', true) IS DISTINCT FROM 'on')
EXECUTE FUNCTION public.ticket_morning_wait();

-- Morning pass: called by the 5-minute check. Routes waiting tickets with the normal rule
-- once the overnight window has ended. Returns how many were routed.
CREATE OR REPLACE FUNCTION public.route_morning_waiting()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE t record; r record; n int := 0;
BEGIN
  IF public.ticket_overnight_at(now()) THEN RETURN 0; END IF;
  FOR t IN SELECT id, external_source, functional_role_code, work_type_id FROM public.tickets
            WHERE assignment_source = 'morning_wait' AND assigned_to IS NULL
              AND archived_at IS NULL AND status NOT IN ('resolved', 'closed')
            FOR UPDATE SKIP LOCKED LOOP
    SELECT * INTO r FROM public.ticket_route_at(
      CASE WHEN lower(coalesce(t.external_source, '')) = 'breezeway'
             AND t.functional_role_code IS NULL AND t.work_type_id IS NULL
           THEN 'po_day' ELSE t.functional_role_code END,
      t.work_type_id, now());
    UPDATE public.tickets SET assigned_to = r.user_id, current_action_owner = r.user_id,
           assignment_source = coalesce(r.source, 'morning_wait'),
           assignment_note = 'Came in overnight and waited for the morning shift. ' || coalesce(r.note, '')
     WHERE id = t.id AND assigned_to IS NULL;
    IF r.user_id IS NOT NULL THEN n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.route_morning_waiting() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.route_morning_waiting() TO service_role;
REVOKE ALL ON FUNCTION public.ticket_morning_wait() FROM PUBLIC, anon, authenticated;
