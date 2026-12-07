BEGIN;
CREATE OR REPLACE FUNCTION private.breezeway_bridge_apply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
DECLARE
  _on boolean;
  _line timestamptz;
  _prop record;
  _reason text;
  _ticket uuid;
  _routine uuid;
  _priority text;
  _at timestamptz;
  _link text;
  -- Finished stage: Finished, Approved and Closed all sit in it. Lawn care is maintenance.
  _maint boolean := lower(coalesce(NEW.department, '')) IN ('maintenance', 'inspection')
                    AND (lower(coalesce(NEW.stage, '')) = 'finished'
                         OR lower(coalesce(NEW.status, '')) IN ('finished', 'approved', 'closed'));
BEGIN
  IF coalesce(current_setting('resolve.breezeway_bridge_applying', true), '') = 'on' THEN
    RETURN NEW;
  END IF;
  IF NEW.breezeway_task_id IS NULL OR NOT (NEW.reported_issue IS TRUE OR _maint) THEN
    RETURN NEW;
  END IF;
  -- Bridge off: nothing is created and nothing is recorded (turning it off stops creation).
  SELECT enabled INTO _on FROM public.feature_flags WHERE key = 'breezeway_bridge';
  IF NOT coalesce(_on, false) THEN
    RETURN NEW;
  END IF;

  BEGIN
    _line := private.breezeway_bridge_start_line();
    SELECT p.id, p.name, p.nickname, p.is_demo, p.breezeway_mapping_state
      INTO _prop FROM public.properties p WHERE p.id = NEW.property_id;
    _link := coalesce(nullif(btrim(NEW.report_url), ''),
                      'https://app.breezeway.io/task/' || NEW.breezeway_task_id);

    -- Reported Issue: one ordinary ticket, unowned, From Breezeway, Team B.
    IF NEW.reported_issue IS TRUE AND NOT EXISTS (
         SELECT 1 FROM public.breezeway_bridge_records
          WHERE breezeway_task_id = NEW.breezeway_task_id AND kind = 'reported_issue' AND outcome = 'created') THEN
      -- Never later than Breezeway's own last update: old work first seen late stays old.
      _at := least(coalesce(NEW.breezeway_created_at, NEW.created_at),
                   coalesce(NEW.breezeway_updated_at, NEW.breezeway_created_at, NEW.created_at));
      _reason := private.breezeway_bridge_skip_reason(_on, _line, _at, _prop.id, _prop.breezeway_mapping_state);
      IF _reason IS NULL AND NEW.linked_ticket_id IS NOT NULL THEN
        _reason := 'already has a ticket';
      END IF;
      IF _reason IS NOT NULL THEN
        INSERT INTO public.breezeway_bridge_records
          (breezeway_task_id, work_order_id, breezeway_home_id, property_id, kind, outcome, reason, ticket_id)
        VALUES (NEW.breezeway_task_id, NEW.id, NEW.breezeway_home_id, NEW.property_id,
                'reported_issue', 'skipped', _reason, NEW.linked_ticket_id)
        ON CONFLICT DO NOTHING;
      ELSE
        _priority := CASE lower(coalesce(NEW.priority, ''))
                       WHEN 'urgent' THEN 'p1' WHEN 'high' THEN 'p2' ELSE 'p3' END;
        -- A normal ticket: the clocks start when Resolve receives it, with the same priority
        -- defaults as every other new ticket (slaDueDates in src/lib/tickets.ts).
        INSERT INTO public.tickets
          (record_type, title, description, property_id, priority, suggested_priority, status,
           source_channel, initiator_type, external_source, external_id, external_url,
           external_synced_at, breezeway_task_id, reported_at, department_code, is_demo,
           response_due_at, action_due_at)
        VALUES ('active_task', coalesce(nullif(btrim(NEW.name), ''), 'Breezeway reported issue'),
                NEW.description, NEW.property_id, _priority, _priority, 'open',
                'breezeway', 'external', 'breezeway', NEW.breezeway_task_id::text, _link,
                now(), NEW.breezeway_task_id, least(now(), coalesce(_at, now())), 'operations',
                coalesce(_prop.is_demo, false),
                now() + make_interval(mins => CASE _priority WHEN 'p1' THEN 3 WHEN 'p2' THEN 30 ELSE 120 END),
                now() + make_interval(mins => CASE _priority WHEN 'p1' THEN 5 WHEN 'p2' THEN 60 ELSE 480 END))
        ON CONFLICT (external_source, external_id)
          WHERE external_source IS NOT NULL AND external_id IS NOT NULL
          DO NOTHING
        RETURNING id INTO _ticket;
        IF _ticket IS NULL THEN
          SELECT id INTO _ticket FROM public.tickets
           WHERE external_source = 'breezeway' AND external_id = NEW.breezeway_task_id::text;
        END IF;
        PERFORM set_config('resolve.breezeway_bridge_applying', 'on', true);
        UPDATE public.breezeway_work_orders
           SET linked_ticket_id = coalesce(linked_ticket_id, _ticket), bridge_keep = true
         WHERE id = NEW.id;
        PERFORM set_config('resolve.breezeway_bridge_applying', '', true);
        INSERT INTO public.breezeway_bridge_records
          (breezeway_task_id, work_order_id, breezeway_home_id, property_id, kind, outcome, ticket_id)
        VALUES (NEW.breezeway_task_id, NEW.id, NEW.breezeway_home_id, NEW.property_id,
                'reported_issue', 'created', _ticket)
        ON CONFLICT DO NOTHING;
      END IF;
    END IF;

    -- Finished maintenance (lawn too): one Maintenance Review for Team B, due 24 hours after finish.
    IF _maint AND NEW.finished_at IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.breezeway_bridge_records
          WHERE breezeway_task_id = NEW.breezeway_task_id AND kind = 'maintenance_review' AND outcome = 'created') THEN
      _at := least(NEW.finished_at, coalesce(NEW.breezeway_updated_at, NEW.finished_at));
      _reason := private.breezeway_bridge_skip_reason(_on, _line, _at, _prop.id, _prop.breezeway_mapping_state);
      IF _reason IS NULL AND private.breezeway_is_new_house(NEW.breezeway_home_id, NEW.tags, _prop.name, _prop.nickname) THEN
        _reason := 'New House home';
      END IF;
      IF _reason IS NOT NULL THEN
        INSERT INTO public.breezeway_bridge_records
          (breezeway_task_id, work_order_id, breezeway_home_id, property_id, kind, outcome, reason)
        VALUES (NEW.breezeway_task_id, NEW.id, NEW.breezeway_home_id, NEW.property_id,
                'maintenance_review', 'skipped', _reason)
        ON CONFLICT DO NOTHING;
      ELSE
        INSERT INTO public.routine_controls
          (kind, event_key, property_id, title, status, team, due_at, is_demo)
        VALUES ('maintenance_review', 'bz_maint:' || NEW.id, NEW.property_id,
                coalesce(nullif(btrim(NEW.name), ''), CASE WHEN lower(NEW.department)='inspection' THEN 'Inspection review' ELSE 'Maintenance review' END), 'due',
                'property_operations', NEW.finished_at + interval '24 hours',
                coalesce(_prop.is_demo, false))
        ON CONFLICT (kind, event_key) DO NOTHING
        RETURNING id INTO _routine;
        PERFORM set_config('resolve.breezeway_bridge_applying', 'on', true);
        UPDATE public.breezeway_work_orders SET bridge_keep = true WHERE id = NEW.id;
        PERFORM set_config('resolve.breezeway_bridge_applying', '', true);
        IF _routine IS NULL THEN
          SELECT id INTO _routine FROM public.routine_controls
           WHERE kind = 'maintenance_review' AND event_key = 'bz_maint:' || NEW.id;
          INSERT INTO public.breezeway_bridge_records
            (breezeway_task_id, work_order_id, breezeway_home_id, property_id, kind, outcome, reason, routine_id)
          VALUES (NEW.breezeway_task_id, NEW.id, NEW.breezeway_home_id, NEW.property_id,
                  'maintenance_review', 'skipped', 'a review already exists', _routine)
          ON CONFLICT DO NOTHING;
        ELSE
          INSERT INTO public.breezeway_bridge_records
            (breezeway_task_id, work_order_id, breezeway_home_id, property_id, kind, outcome, routine_id)
          VALUES (NEW.breezeway_task_id, NEW.id, NEW.breezeway_home_id, NEW.property_id,
                  'maintenance_review', 'created', _routine)
          ON CONFLICT DO NOTHING;
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- Never breaks the mirror write. The failure is kept and shown on Integrations.
    PERFORM set_config('resolve.breezeway_bridge_applying', '', true);
    _reason := left(SQLERRM, 300);
    BEGIN
      INSERT INTO public.breezeway_bridge_records
        (breezeway_task_id, work_order_id, breezeway_home_id, property_id, kind, outcome, reason)
      VALUES (NEW.breezeway_task_id, NEW.id, NEW.breezeway_home_id, NEW.property_id,
              CASE WHEN NEW.reported_issue IS TRUE THEN 'reported_issue' ELSE 'maintenance_review' END,
              'failed', _reason);
      INSERT INTO public.integration_events
        (system, direction, operation, status, external_id, error_message)
      VALUES ('breezeway', 'inbound', 'bridge_create', 'failed', NEW.breezeway_task_id::text, _reason);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Breezeway bridge failure for task % not recorded: %', NEW.breezeway_task_id, SQLERRM;
    END;
  END;
  RETURN NEW;
END $function$;
COMMIT;
