CREATE OR REPLACE FUNCTION public.create_departure_review_from_clean(_wo_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  wo record; prop record; res jsonb; live boolean; new_id uuid; dep date; m record; started timestamptz; vacancy boolean;
BEGIN
  SELECT * INTO wo FROM breezeway_work_orders WHERE id = _wo_id;
  IF wo IS NULL OR wo.property_id IS NULL THEN RETURN NULL; END IF;
  IF wo.department IS DISTINCT FROM 'housekeeping' THEN RETURN NULL; END IF;
  IF lower(coalesce(wo.status,'')) NOT IN ('finished','approved','closed') THEN RETURN NULL; END IF;
  vacancy := lower(btrim(coalesce(wo.name,''))) = 'arha vacancy cleaning';
  IF EXISTS (SELECT 1 FROM departure_reviews WHERE breezeway_work_order_id=wo.id) THEN RETURN NULL; END IF;
  res := CASE WHEN vacancy THEN '{}'::jsonb ELSE wo.reservation_snapshot END;
  IF NOT vacancy AND (res IS NULL OR res = 'null'::jsonb) THEN
    SELECT * INTO m FROM departure_clean_matches WHERE breezeway_work_order_id = wo.id AND state = 'matched';
    IF m IS NULL THEN RETURN NULL; END IF;
    res := coalesce(m.reservation, '{}'::jsonb) || jsonb_build_object('ownerrez_booking_id', m.ownerrez_booking_id, 'departure', m.checkout_date);
  END IF;
  IF NOT vacancy AND (res->>'departure') IS NULL THEN RETURN NULL; END IF;
  dep := (res->>'departure')::date;
  IF dep > (now() AT TIME ZONE 'America/Chicago')::date THEN RETURN NULL; END IF;
  SELECT id, is_demo INTO prop FROM properties WHERE id = wo.property_id;
  SELECT coalesce((value->>'enabled')::boolean, false), nullif(value->>'started_at','')::timestamptz INTO live, started
    FROM app_settings WHERE key = 'departure_review_live_homes';
  IF NOT coalesce(prop.is_demo, false) THEN
    IF NOT coalesce(live, false) THEN RETURN NULL; END IF;
    -- Forward only: a real home's clean finished before the switch was turned on never creates a review.
    IF started IS NULL OR coalesce(wo.finished_at, wo.breezeway_updated_at) IS NULL
       OR coalesce(wo.finished_at, wo.breezeway_updated_at) < started THEN RETURN NULL; END IF;
  END IF;
  -- One review per reservation even if several cleans exist.
  IF (res->>'ownerrez_booking_id') IS NOT NULL AND EXISTS (
    SELECT 1 FROM departure_reviews WHERE property_id = wo.property_id AND ownerrez_booking_id = res->>'ownerrez_booking_id'
  ) THEN RETURN NULL; END IF;

  INSERT INTO departure_reviews (property_id, breezeway_work_order_id, breezeway_task_id, event_key,
    guest_name, stay_arrival, stay_departure, ownerrez_booking_id, reservation_code, booking_source,
    deposit_payer, deposit_amount, clean_name, clean_completed_at, clean_completed_exact, cleaner_name, clean_photo_count, is_demo)
  VALUES (wo.property_id, wo.id, wo.breezeway_task_id,
    'clean:' || wo.breezeway_task_id || ':' || CASE WHEN vacancy THEN 'vacancy' ELSE coalesce(res->>'ownerrez_booking_id', res->>'reservation_code', dep::text) END,
    res->>'guest_name', (res->>'arrival')::date, dep, res->>'ownerrez_booking_id', res->>'reservation_code', res->>'booking_source',
    res->>'deposit_payer', nullif(res->>'deposit_amount','')::numeric,
    wo.name, coalesce(wo.finished_at, wo.breezeway_updated_at), wo.finished_at IS NOT NULL,
    (SELECT string_agg(coalesce(a->>'name', trim(coalesce(a->>'first_name','') || ' ' || coalesce(a->>'last_name',''))), ', ')
       FROM jsonb_array_elements(CASE WHEN jsonb_typeof(wo.assignees)='array' THEN wo.assignees ELSE '[]'::jsonb END) a),
    wo.photo_count, coalesce(prop.is_demo, false))
  ON CONFLICT (event_key) DO NOTHING
  RETURNING id INTO new_id;

  IF new_id IS NOT NULL THEN
    INSERT INTO cleaning_reviews (departure_review_id, property_id, breezeway_task_id, ownerrez_booking_id, reservation_code, cleaner_name, is_demo)
    SELECT id, property_id, breezeway_task_id, ownerrez_booking_id, reservation_code, cleaner_name, is_demo FROM departure_reviews WHERE id = new_id;
    INSERT INTO departure_review_events (departure_review_id, property_id, event_type, summary)
    VALUES (new_id, wo.property_id, 'created', CASE WHEN vacancy THEN 'Cleaning review created: vacancy clean completed in Breezeway' ELSE 'Departure Review created — departure clean completed in Breezeway' END);
  END IF;
  RETURN new_id;
END $function$;
CREATE FUNCTION private.review_after_clean_match() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.state='matched' THEN PERFORM public.create_departure_review_from_clean(NEW.breezeway_work_order_id); END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.review_after_clean_match() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER review_after_clean_match AFTER INSERT OR UPDATE OF state,reservation,ownerrez_booking_id,checkout_date ON public.departure_clean_matches FOR EACH ROW EXECUTE FUNCTION private.review_after_clean_match();
INSERT INTO audit_log(actor_id,actor_label,action,entity_type,entity_label,reason,after_value)
VALUES('98bd6696-4018-4965-b645-0471c5ae3925','Admin','cleaning_coverage.apply','function','Cleaning review coverage','Vacancy reviews without fictional stays; matched cleans recheck the canonical gate.',jsonb_build_object('switchChanged',false,'backfill',false));
