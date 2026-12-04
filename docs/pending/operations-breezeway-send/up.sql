-- Operations ticket sends use the existing outbound switch and link directly to Breezeway.
-- Standalone internal Resolve work orders stay refused while internal_work_orders is off.
CREATE OR REPLACE FUNCTION private.refuse_internal_work_orders()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'internal_work_orders'), false) THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'breezeway_outbound_tasks' THEN
    -- Onboarding sends follow their own switch, unchanged.
    IF NEW.source_type = 'onboarding_task'
       AND coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'onboarding_breezeway_send'), false) THEN
      RETURN NEW;
    END IF;
    -- A ticket send has no internal Work Order row while that separate switch is off.
    -- Repeat the verified-home, record-state and Admin sending-scope gates in the database.
    IF NEW.source_type = 'ticket'
       AND NEW.work_order_id IS NULL
       AND coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'breezeway_outbound'), false)
       AND EXISTS (
         SELECT 1
         FROM public.tickets t
         JOIN public.properties p ON p.id = t.property_id
         WHERE t.id = NEW.ticket_id
           AND t.property_id = NEW.property_id
           AND NOT coalesce(t.is_demo, false)
           AND t.archived_at IS NULL
           AND NOT coalesce(p.is_demo, false)
           AND p.archived_at IS NULL
           AND coalesce(p.active, true)
           AND p.breezeway_mapping_state = 'verified'
           AND p.breezeway_property_id = NEW.breezeway_home_id
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.breezeway_sending_settings s
         WHERE s.mode NOT IN ('all_verified', 'pilot_only')
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.breezeway_sending_settings s
         WHERE s.mode = 'pilot_only'
           AND NOT NEW.property_id = ANY(s.home_ids)
       ) THEN
      RETURN NEW;
    END IF;
  END IF;
  IF TG_TABLE_NAME = 'work_orders' THEN
    IF coalesce(NEW.is_demo, false) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Work orders are made in Breezeway for now. Link the Breezeway work order on the ticket.'
      USING ERRCODE = '42501';
  END IF;
  RAISE EXCEPTION 'Nothing is sent to Breezeway from Resolve for now. Make the task in Breezeway.'
    USING ERRCODE = '42501';
END $function$;
