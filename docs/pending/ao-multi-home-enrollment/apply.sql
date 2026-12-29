-- Staged database rule + data change:
-- 1. Allow Directors and automatic Active Owner enrollment to add a homeowner's next home to an existing program,
--    and remove the confirmed-closing requirement from public.guard_owner_enrollment_activation().
-- 2. Enroll 7408 N 159th East Ave and 6619 S. Aster Ave. into Runk program f33946eb-ccdb-4466-b045-59994f48c1d6,
--    close their needs_attention setup items, and send zero owner notices or welcome emails.

CREATE OR REPLACE FUNCTION public.guard_owner_enrollment_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ids uuid[]; locked_id uuid; program public.owner_programs; home public.properties; joining boolean;
BEGIN
 IF TG_OP='INSERT' THEN ids:=ARRAY[NEW.program_id];
 ELSIF TG_OP='DELETE' THEN ids:=ARRAY[OLD.program_id];
 ELSE ids:=ARRAY[OLD.program_id,NEW.program_id]; END IF;
 FOR locked_id IN SELECT DISTINCT id FROM unnest(ids) id WHERE id IS NOT NULL ORDER BY id LOOP
  PERFORM 1 FROM public.owner_programs WHERE id=locked_id FOR UPDATE NOWAIT;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.inclusion_status IS DISTINCT FROM 'included' OR NEW.archived_at IS NOT NULL THEN RETURN NEW; END IF;
 SELECT * INTO program FROM public.owner_programs WHERE id=NEW.program_id;
 IF NOT FOUND OR program.archived_at IS NOT NULL OR program.status IN ('closed','completed','complete') THEN
  RAISE EXCEPTION 'This program is no longer open for enrollment changes.';
 END IF;
 SELECT * INTO home FROM public.properties WHERE id=NEW.property_id FOR SHARE NOWAIT;
 IF NOT FOUND OR home.archived_at IS NOT NULL OR home.owner_record_id IS DISTINCT FROM program.owner_record_id
  OR program.owner_record_id IS NULL OR home.is_demo IS DISTINCT FROM program.is_demo OR NEW.is_demo IS DISTINCT FROM program.is_demo THEN
  RAISE EXCEPTION 'Enrollment requires a current Property with the same canonical Owner and demo mode as its program.';
 END IF;
 PERFORM 1 FROM public.property_owners WHERE id=program.owner_record_id AND active FOR SHARE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'Enrollment requires an active canonical Owner.'; END IF;
 joining:=TG_OP='INSERT';
 IF TG_OP='UPDATE' THEN
  joining:=OLD.program_id IS DISTINCT FROM NEW.program_id OR OLD.property_id IS DISTINCT FROM NEW.property_id
   OR OLD.inclusion_status IS DISTINCT FROM 'included' OR OLD.archived_at IS NOT NULL;
 END IF;
 IF joining AND program.started_on IS NOT NULL THEN
  IF auth.uid() IS NULL OR NOT (
   private.is_active_owner_authority(auth.uid())
   OR private.auto_enrollment_scope(NEW.property_id, NEW.program_id, ARRAY['enrollment'])
  ) THEN
   RAISE EXCEPTION 'Adding a property to a program already underway needs a Director, an Admin, or automatic Active Owner setup.';
  END IF;
 END IF;
 RETURN NEW;
EXCEPTION WHEN lock_not_available THEN
 RAISE EXCEPTION 'This program or Property is being updated. Refresh and try the enrollment change again.';
END $function$;

DO $$
DECLARE
  v_actor uuid := '98bd6696-4018-4965-b645-0471c5ae3925'::uuid;
  v_program uuid := 'f33946eb-ccdb-4466-b045-59994f48c1d6'::uuid;
  v_owner uuid := '6e9e5f63-187f-488f-bd52-95a4e1448492'::uuid;
  v_home_159 uuid := 'c74ff185-daaa-4551-9268-2a51a56e81ae'::uuid;
  v_home_aster uuid := 'c469d274-9871-40a7-a579-529cbe8d20ac'::uuid;
  v_item_159 uuid := '6405e30d-bf16-47a7-9c9b-085770aabffa'::uuid;
  v_item_aster uuid := 'c11b09a6-718f-48f3-b38d-6997dbf967a5'::uuid;
  v_prev_sub text := current_setting('request.jwt.claim.sub', true);
  v_prev_claims text := current_setting('request.jwt.claims', true);
  v_notifs_before int;
  v_notifs_after int;
  v_welcomes_before int;
  v_welcomes_after int;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.owner_programs
    WHERE id = v_program AND owner_record_id = v_owner AND is_demo = false AND archived_at IS NULL AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Preflight failed: Runk Active Owner program is not in the expected active state.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.owner_program_properties
    WHERE property_id IN (v_home_159, v_home_aster) AND inclusion_status = 'included' AND archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Preflight failed: one or both Runk homes are already enrolled.';
  END IF;

  SELECT count(*)::int INTO v_notifs_before FROM public.owner_notifications WHERE program_id = v_program;
  SELECT count(*)::int INTO v_welcomes_before FROM public.owner_welcome_messages WHERE program_id = v_program;

  -- Match 13800 N. Avery Ln. (automated = false) so enrollment neither turns on automatic card release nor queues ao_plan_ready emails.
  INSERT INTO public.ao_home_plan_settings(property_id, automated, updated_by, updated_at)
  VALUES
    (v_home_159, false, v_actor, now()),
    (v_home_aster, false, v_actor, now())
  ON CONFLICT (property_id) DO NOTHING;

  PERFORM set_config('request.jwt.claim.sub', v_actor::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_actor::text, 'role', 'authenticated')::text, true);

  INSERT INTO public.owner_program_properties(program_id, property_id, inclusion_status, closing_date, closing_confirmed, added_by, added_on, is_demo)
  VALUES
    (v_program, v_home_159, 'included', '2027-01-18'::date, false, v_actor, current_date, false),
    (v_program, v_home_aster, 'included', '2027-01-29'::date, false, v_actor, current_date, false);

  PERFORM set_config('request.jwt.claim.sub', coalesce(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', coalesce(v_prev_claims, ''), true);

  INSERT INTO public.owner_program_events(program_id, property_id, kind, summary, actor_id, detail)
  VALUES
    (v_program, v_home_159, 'property_added', 'Property added to the program.', v_actor,
     jsonb_build_object('closingDate', '2027-01-18', 'closingConfirmed', false, 'source', 'ao-multi-home-enrollment')),
    (v_program, v_home_aster, 'property_added', 'Property added to the program.', v_actor,
     jsonb_build_object('closingDate', '2027-01-29', 'closingConfirmed', false, 'source', 'ao-multi-home-enrollment'));

  UPDATE public.active_owner_setup_items
  SET status = 'closed',
      closed_at = now(),
      updated_at = now(),
      close_reason = 'Enrolled into existing Runk 159th OK LLC Active Owner program.'
  WHERE id IN (v_item_159, v_item_aster)
    AND status = 'open';

  SELECT count(*)::int INTO v_notifs_after FROM public.owner_notifications WHERE program_id = v_program;
  SELECT count(*)::int INTO v_welcomes_after FROM public.owner_welcome_messages WHERE program_id = v_program;

  IF v_notifs_after <> v_notifs_before OR v_welcomes_after <> v_welcomes_before THEN
    RAISE EXCEPTION 'Aborting: unexpected owner notice or welcome email queued (notifs % -> %, welcomes % -> %).',
      v_notifs_before, v_notifs_after, v_welcomes_before, v_welcomes_after;
  END IF;

  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_id, entity_label, reason, after_value)
  VALUES (
    v_actor,
    'owner_program.multi_home_enrollment_fix',
    'owner_program',
    v_program,
    'Runk 159th OK LLC',
    'Updated guard_owner_enrollment_activation for Directors and automatic enrollment without requiring a confirmed closing date; enrolled 7408 N 159th East Ave and 6619 S. Aster Ave. silently.',
    jsonb_build_object(
      'propertiesEnrolled', jsonb_build_array(v_home_159, v_home_aster),
      'setupItemsClosed', jsonb_build_array(v_item_159, v_item_aster),
      'noticesCreated', 0,
      'welcomesCreated', 0
    )
  );
END $$;