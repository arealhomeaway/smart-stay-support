-- Exact undo. Run only in a transaction after reviewing its guards; it refuses real activity.
DO $guard$
DECLARE started timestamptz;
BEGIN
  SELECT (payload->>'started_at')::timestamptz INTO started FROM private.active_owner_year_round_backup WHERE key='meta';
  IF started IS NULL THEN RAISE EXCEPTION 'No package backup; this undo does not apply.'; END IF;
  IF EXISTS(SELECT 1 FROM public.ao_appliance_verifications WHERE status<>'pending') THEN RAISE EXCEPTION 'An appliance verification was completed; preserve that work.'; END IF;
  IF EXISTS(SELECT 1 FROM public.onboarding_tasks t WHERE t.id IN ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003')
    AND (t.status<>'open' OR t.completed_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.onboarding_task_breezeway_links l WHERE l.task_id=t.id))) THEN RAISE EXCEPTION 'A new essentials-list step has work; preserve it.'; END IF;
  IF EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('N10','A14','A66') AND (
    pc.owner_completed_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.ao_contributions x WHERE x.plan_card_id=pc.id)
    OR EXISTS(SELECT 1 FROM public.owner_work_saves x WHERE x.card_id=pc.id))) THEN RAISE EXCEPTION 'A repeat card has homeowner activity; this undo will not remove it.'; END IF;
  IF EXISTS(SELECT 1 FROM public.owner_notifications n WHERE n.created_at>=started AND (
    n.review_id IN (SELECT (replace(key,'review:',''))::uuid FROM private.active_owner_year_round_backup WHERE key LIKE 'review:%')
    OR n.review_id IN (SELECT pc.owner_review_id FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code='A66'))
    AND (n.read_at IS NOT NULL OR n.delivered_at IS NOT NULL OR coalesce(n.email_status,'held') NOT IN ('held','skipped','not_sent'))) THEN
    RAISE EXCEPTION 'A package notice was read or delivered; preserve it and use a compensating change.';
  END IF;
END $guard$;

DELETE FROM public.owner_notifications n WHERE n.created_at>=(SELECT (payload->>'started_at')::timestamptz FROM private.active_owner_year_round_backup WHERE key='meta')
  AND n.read_at IS NULL AND n.delivered_at IS NULL AND coalesce(n.email_status,'held') IN ('held','skipped','not_sent') AND (
    n.review_id IN (SELECT (replace(key,'review:',''))::uuid FROM private.active_owner_year_round_backup WHERE key LIKE 'review:%')
    OR n.review_id IN (SELECT pc.owner_review_id FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code='A66'));

UPDATE public.ao_home_plan_cards SET linked_task_id=NULL WHERE linked_task_id IN ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003');
DELETE FROM public.onboarding_tasks WHERE id IN ('a1000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003');

WITH removed AS (
  DELETE FROM public.ao_home_plan_cards pc USING public.ao_library_cards c WHERE c.id=pc.card_id AND c.code='A66' RETURNING pc.owner_review_id
) DELETE FROM public.owner_reviews r USING removed WHERE r.id=removed.owner_review_id;
DELETE FROM public.ao_library_cards WHERE code='A66';

UPDATE public.ao_home_plan_cards pc SET join_outcome='locked',unlocked_at=NULL,unlocked_by=NULL,deadline_at=NULL,reminder_at=NULL,cutoff_at=NULL
FROM private.active_owner_year_round_backup b WHERE b.key='plan:'||pc.id::text;
SELECT set_config('resolve.ao_engine_item_update','on',true);
UPDATE public.owner_reviews r SET
  status=b.payload->>'status',recommendation=b.payload->>'recommendation',
  available_from=CASE WHEN b.payload->>'available_from' IS NULL THEN NULL ELSE (b.payload->>'available_from')::timestamptz END,
  respond_by=CASE WHEN b.payload->>'respond_by' IS NULL THEN NULL ELSE (b.payload->>'respond_by')::date END,
  updated_at=(b.payload->>'updated_at')::timestamptz
FROM private.active_owner_year_round_backup b WHERE b.key='review:'||r.id::text;
SELECT set_config('resolve.ao_engine_item_update','',true);

DELETE FROM public.ao_library_card_history h USING public.ao_library_cards c,private.active_owner_year_round_backup b
WHERE c.id=h.card_id AND b.key='card:'||c.id::text AND h.version=(b.payload->>'version')::integer+1;
UPDATE public.ao_library_cards c SET
  title=b.payload->>'title',what_text=b.payload->>'what_text',why_text=b.payload->>'why_text',how_text=b.payload->>'how_text',
  required_output=b.payload->>'required_output',documentation_note=b.payload->>'documentation_note',
  opens_text=b.payload->>'opens_text',lock_rule=b.payload->>'lock_rule',
  linked_template_task_ids=COALESCE((SELECT array_agg(value::uuid) FROM jsonb_array_elements_text(COALESCE(b.payload->'linked_template_task_ids','[]'::jsonb))),'{}'::uuid[]),
  repeat_rule=b.payload->>'repeat_rule',version=(b.payload->>'version')::integer,
  updated_at=(b.payload->>'updated_at')::timestamptz
FROM private.active_owner_year_round_backup b WHERE b.key='card:'||c.id::text;

DELETE FROM public.ao_appliance_verifications;
DROP FUNCTION public.ao_start_appliance_verification(uuid);
DROP FUNCTION public.ao_complete_appliance_verification(uuid,text,jsonb);
DROP TABLE public.ao_appliance_verifications;
DROP FUNCTION public.owner_home_work_orders(uuid,uuid[],boolean);
DROP FUNCTION public.owner_stay_records(uuid,uuid[],boolean);
DROP FUNCTION public.ao_owner_portal_plan(uuid);

CREATE OR REPLACE FUNCTION public.ao_owner_portal_plan(_program uuid)
 RETURNS TABLE(plan_card_id uuid, property_id uuid, code text, title text, what_text text, opens_text text, lane text, stage_window text, output_fields jsonb, join_outcome text, unlocked_at timestamp with time zone, deadline_at timestamp with time zone, expired_at timestamp with time zone, owner_completed_at timestamp with time zone, owner_review_id uuid, once_per_owner boolean, meeting_type text, repeat_rule text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT pc.id, pc.property_id, c.code, c.title, c.what_text, c.opens_text, c.lane, c.stage_window, c.output_fields, pc.join_outcome,
         pc.unlocked_at, pc.deadline_at, pc.expired_at, pc.owner_completed_at, pc.owner_review_id, c.once_per_owner,
         c.meeting_type, c.repeat_rule
  FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id = pc.card_id
  JOIN public.ao_home_plan_settings s ON s.property_id = pc.property_id AND s.automated
  WHERE pc.program_id = _program AND pc.join_outcome IN ('locked','open')
    AND auth.uid() IS NOT NULL
    AND (private.owner_current_property_for_actor(auth.uid(), pc.property_id, _program) OR public.is_internal_staff(auth.uid()))
  ORDER BY c.code
$function$;

CREATE OR REPLACE FUNCTION public.ao_submit_card(_plan_card uuid, _values jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE pc public.ao_home_plan_cards; cid uuid; uid uuid := auth.uid(); sib public.ao_home_plan_cards;
BEGIN
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id = _plan_card FOR UPDATE;
  IF NOT FOUND OR uid IS NULL
     OR NOT private.owner_current_property_for_actor(uid, pc.property_id, pc.program_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF pc.unlocked_at IS NULL THEN RAISE EXCEPTION 'This item is not open yet'; END IF;
  IF pc.expired_at IS NOT NULL THEN RAISE EXCEPTION 'This item has closed'; END IF;
  IF pc.owner_completed_at IS NOT NULL THEN RAISE EXCEPTION 'Another homeowner already answered this item'; END IF;
  INSERT INTO public.ao_contributions(plan_card_id, property_id, program_id, card_id, submitted_by, field_values)
    VALUES (pc.id, pc.property_id, pc.program_id, pc.card_id, uid, coalesce(_values, '{}'::jsonb)) RETURNING id INTO cid;
  IF EXISTS (SELECT 1 FROM public.ao_library_cards c WHERE c.id = pc.card_id AND c.repeat_rule = 'weekly_manual_close') THEN
    RETURN cid;
  END IF;
  UPDATE public.ao_home_plan_cards SET owner_completed_at = now() WHERE id = pc.id;
  UPDATE public.owner_reviews SET status = 'answered', responded_at = now(), updated_at = now() WHERE id = pc.owner_review_id;
  IF EXISTS (SELECT 1 FROM public.ao_library_cards c WHERE c.id = pc.card_id AND c.once_per_owner) THEN
    FOR sib IN SELECT * FROM public.ao_home_plan_cards s
               WHERE s.program_id = pc.program_id AND s.card_id = pc.card_id AND s.id <> pc.id
                 AND s.unlocked_at IS NOT NULL AND s.expired_at IS NULL AND s.owner_completed_at IS NULL
               FOR UPDATE LOOP
      CONTINUE WHEN NOT private.owner_current_property_for_actor(uid, sib.property_id, sib.program_id);
      INSERT INTO public.ao_contributions(plan_card_id, property_id, program_id, card_id, submitted_by, field_values)
        VALUES (sib.id, sib.property_id, sib.program_id, sib.card_id, uid, coalesce(_values, '{}'::jsonb));
      UPDATE public.ao_home_plan_cards SET owner_completed_at = now() WHERE id = sib.id;
      UPDATE public.owner_reviews SET status = 'answered', responded_at = now(), updated_at = now() WHERE id = sib.owner_review_id;
    END LOOP;
  END IF;
  RETURN cid;
END $function$;

CREATE OR REPLACE FUNCTION public.ao_submit_card(_plan_card uuid, _values jsonb, _files jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); pc public.ao_home_plan_cards; f jsonb; new_files jsonb := coalesce(_files, '[]'::jsonb); cid uuid;
BEGIN
  IF jsonb_typeof(new_files) <> 'array' OR jsonb_array_length(new_files) > 20 THEN RAISE EXCEPTION 'Attach up to 20 files.'; END IF;
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id = _plan_card;
  IF NOT FOUND OR uid IS NULL OR NOT private.owner_current_property_for_actor(uid, pc.property_id, pc.program_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  FOR f IN SELECT * FROM jsonb_array_elements(new_files) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.id = (f ->> 'document_id')::uuid AND d.deleted_at IS NULL
                     AND (d.property_id = pc.property_id OR (d.entity_type = 'property' AND d.entity_id = pc.property_id))
                     AND d.uploaded_by = uid) THEN
      RAISE EXCEPTION 'A file is not one of your files on this home.';
    END IF;
  END LOOP;
  new_files := coalesce((SELECT jsonb_agg(jsonb_build_object('document_id', x ->> 'document_id', 'name', left(coalesce(x ->> 'name', ''), 300)))
                       FROM jsonb_array_elements(new_files) x), '[]'::jsonb);
  cid := public.ao_submit_card(_plan_card, _values);
  IF jsonb_array_length(new_files) > 0 THEN
    UPDATE public.ao_contributions x SET files = new_files
     WHERE x.id = cid
        OR (x.program_id = pc.program_id AND x.card_id = pc.card_id AND x.submitted_by = uid AND x.submitted_at = now());
  END IF;
  RETURN cid;
END $function$;

CREATE OR REPLACE FUNCTION public.ao_edit_card_answer(_plan_card uuid, _values jsonb, _files jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); pc public.ao_home_plan_cards; c public.ao_library_cards; con public.ao_contributions;
  f jsonb; new_files jsonb := coalesce(_files, '[]'::jsonb); vals jsonb := coalesce(_values, '{}'::jsonb);
  change_id uuid; mid uuid; sib public.ao_home_plan_cards;
BEGIN
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id = _plan_card FOR UPDATE;
  IF NOT FOUND OR uid IS NULL OR NOT private.owner_current_property_for_actor(uid, pc.property_id, pc.program_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM public.ao_library_cards WHERE id = pc.card_id;
  IF pc.owner_completed_at IS NULL AND c.repeat_rule IS DISTINCT FROM 'weekly_manual_close' THEN RAISE EXCEPTION 'Send your answer first.'; END IF;
  IF jsonb_typeof(vals) <> 'object' THEN RAISE EXCEPTION 'Your answer could not be read.'; END IF;
  IF jsonb_typeof(new_files) <> 'array' OR jsonb_array_length(new_files) > 20 THEN RAISE EXCEPTION 'Attach up to 20 files.'; END IF;
  SELECT * INTO con FROM public.ao_contributions WHERE plan_card_id = pc.id ORDER BY submitted_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    -- Finished with nothing saved: her first answer starts the record (an empty before in history).
    IF vals = '{}'::jsonb AND jsonb_array_length(new_files) = 0 THEN RAISE EXCEPTION 'Write your answer or add a file first.'; END IF;
    INSERT INTO public.ao_contributions(plan_card_id, property_id, program_id, card_id, submitted_by, field_values, files)
      VALUES (pc.id, pc.property_id, pc.program_id, pc.card_id, uid, '{}'::jsonb, '[]'::jsonb)
      RETURNING * INTO con;
  END IF;
  FOR f IN SELECT * FROM jsonb_array_elements(new_files) LOOP
    IF NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.id = (f ->> 'document_id')::uuid AND d.deleted_at IS NULL
                     AND (d.property_id = pc.property_id OR (d.entity_type = 'property' AND d.entity_id = pc.property_id))
                     AND (d.uploaded_by = uid OR con.files @> jsonb_build_array(jsonb_build_object('document_id', f ->> 'document_id')))) THEN
      RAISE EXCEPTION 'A file is not one of your files on this home.';
    END IF;
  END LOOP;
  new_files := coalesce((SELECT jsonb_agg(jsonb_build_object('document_id', x ->> 'document_id', 'name', left(coalesce(x ->> 'name', ''), 300)))
                       FROM jsonb_array_elements(new_files) x), '[]'::jsonb);
  IF con.field_values = vals AND con.files = new_files THEN RAISE EXCEPTION 'Nothing changed.'; END IF;
  mid := public.post_home_chat_message(pc.property_id, 'owner', 'I updated my answer on ' || c.title || '.', '[]'::jsonb, '{}'::uuid[]);
  INSERT INTO public.ao_contribution_changes(plan_card_id, contribution_id, property_id, program_id, changed_by,
      before_values, after_values, before_files, after_files, chat_message_id)
    VALUES (pc.id, con.id, pc.property_id, pc.program_id, uid, con.field_values, vals, con.files, new_files, mid)
    RETURNING id INTO change_id;
  UPDATE public.ao_contributions SET field_values = vals, files = new_files WHERE id = con.id;
  PERFORM private.record_homeowner_update(pc.program_id, pc.property_id, 'card', pc.id, c.title, pc.linked_task_id,
    'Homeowner updated the answer on ' || c.title, NULL, mid);
  -- A market card answered once for every home keeps one answer: its other homes' copies follow.
  IF c.once_per_owner THEN
    FOR sib IN SELECT * FROM public.ao_home_plan_cards s
                WHERE s.program_id = pc.program_id AND s.card_id = pc.card_id AND s.id <> pc.id AND s.owner_completed_at IS NOT NULL LOOP
      CONTINUE WHEN NOT private.owner_current_property_for_actor(uid, sib.property_id, sib.program_id);
      INSERT INTO public.ao_contribution_changes(plan_card_id, contribution_id, property_id, program_id, changed_by,
          before_values, after_values, before_files, after_files, chat_message_id)
        SELECT sib.id, x.id, sib.property_id, sib.program_id, uid, x.field_values, vals, x.files, new_files, mid
          FROM public.ao_contributions x WHERE x.plan_card_id = sib.id ORDER BY x.submitted_at DESC LIMIT 1;
      UPDATE public.ao_contributions SET field_values = vals, files = new_files
       WHERE id = (SELECT x.id FROM public.ao_contributions x WHERE x.plan_card_id = sib.id ORDER BY x.submitted_at DESC LIMIT 1);
    END LOOP;
  END IF;
  RETURN change_id;
END $function$;

CREATE OR REPLACE FUNCTION public.ao_close_meeting_series(_plan_card uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid:=auth.uid(); pc public.ao_home_plan_cards; editor boolean; prev_flag text;
BEGIN
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=_plan_card FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.ao_library_cards c WHERE c.id=pc.card_id AND c.repeat_rule='weekly_manual_close') THEN
    RAISE EXCEPTION 'This is not an open weekly check-in series.';
  END IF;
  editor:=private.ao_is_editor(uid);
  IF NOT (editor OR private.owner_current_property_for_actor(uid,pc.property_id,pc.program_id)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
  END IF;
  IF pc.owner_completed_at IS NOT NULL THEN RETURN false; END IF;
  IF NOT editor AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.card_id=pc.id AND s.program_id=pc.program_id AND s.actor_id=uid) THEN
    RAISE EXCEPTION 'Log a check-in before closing the series.';
  END IF;
  UPDATE public.ao_home_plan_cards SET owner_completed_at=now() WHERE id=pc.id;
  prev_flag:=current_setting('resolve.ao_engine_item_update',true);
  PERFORM set_config('resolve.ao_engine_item_update','on',true);
  UPDATE public.owner_reviews SET status='answered',responded_at=coalesce(responded_at,now()),updated_at=now() WHERE id=pc.owner_review_id;
  PERFORM set_config('resolve.ao_engine_item_update',coalesce(prev_flag,''),true);
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
  VALUES(uid,CASE WHEN editor THEN 'Active Owner editor' ELSE 'Homeowner' END,'ao_weekly_series_closed','ao_home_plan_card',pc.id,'Weekly check-ins',
    CASE WHEN editor THEN 'Staff closed the series' ELSE 'Homeowner marked the last check-in' END,
    jsonb_build_object('completed',false),jsonb_build_object('completed',true));
  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.owner_update_time_entry(_entry_id uuid, _change jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); original public.owner_time_entries; program public.owner_programs; review public.owner_reviews;
  scope uuid; new_id uuid; mode text; act text; day date; mins integer; note text; paths jsonb; old_paths jsonb; added jsonb; p text;
  comments text; reason text; changed text[] := '{}'; label text; home uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in to change your hours.'; END IF;
  IF _change IS NULL OR jsonb_typeof(_change) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Your change could not be read. Try again.'; END IF;
  mode := coalesce(_change->>'mode', 'edit');
  IF mode NOT IN ('edit', 'add') THEN RAISE EXCEPTION 'Your change could not be read. Try again.'; END IF;
  SELECT program_id INTO scope FROM public.owner_time_entries WHERE id = _entry_id AND owner_user_id = uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'That entry is not available to you.'; END IF;
  program := private.lock_owner_time_program(scope, uid, false, false);
  IF NOT pg_try_advisory_xact_lock(hashtextextended('owner-time-correction:' || _entry_id::text, 0)) THEN
    RAISE EXCEPTION 'This entry is being changed. Refresh and try again.';
  END IF;
  SELECT * INTO original FROM public.owner_time_entries WHERE id = _entry_id FOR UPDATE NOWAIT;
  IF NOT FOUND OR original.program_id IS DISTINCT FROM program.id OR original.owner_user_id IS DISTINCT FROM uid
     OR original.is_demo IS DISTINCT FROM program.is_demo THEN RAISE EXCEPTION 'The entry changed. Refresh and try again.'; END IF;
  IF EXISTS (SELECT 1 FROM public.owner_time_entries WHERE amends_entry_id = original.id AND archived_at IS NULL) THEN
    -- Double save guard (Nov 21): a second click on Save finds her change already on file.
    IF private.owner_time_recent_repeat(program.id, uid,
         CASE WHEN mode = 'edit' THEN coalesce(nullif(_change->>'entryDate', '')::date, original.entry_date) ELSE original.entry_date END,
         CASE WHEN mode = 'edit' THEN coalesce(nullif(_change->>'minutes', '')::integer, original.minutes) ELSE original.minutes END,
         CASE WHEN mode = 'edit' THEN btrim(coalesce(_change->>'activity', original.activity)) ELSE original.activity END,
         _change->>'note', original.id) THEN
      RAISE EXCEPTION 'Already saved.';
    END IF;
    RAISE EXCEPTION 'This entry was already updated. Refresh to see the latest version.';
  END IF;

  old_paths := CASE WHEN jsonb_typeof(original.attachment_paths) = 'array' AND jsonb_array_length(original.attachment_paths) > 0 THEN original.attachment_paths
                    WHEN original.attachment_path IS NOT NULL THEN jsonb_build_array(original.attachment_path)
                    ELSE '[]'::jsonb END;
  -- Files are only added: every file she sent before stays with the entry.
  added := coalesce(_change->'addPaths', '[]'::jsonb);
  IF jsonb_typeof(added) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'One of the files could not be recorded. Try again.'; END IF;
  FOR p IN SELECT jsonb_array_elements_text(added) LOOP
    IF p IS NULL OR length(p) NOT BETWEEN 1 AND 400 OR old_paths ? p
       OR left(p, length('owner_participation/' || program.id::text || '/')) <> 'owner_participation/' || program.id::text || '/' THEN
      RAISE EXCEPTION 'One of the files could not be recorded. Try again.';
    END IF;
  END LOOP;
  paths := old_paths || added;
  IF jsonb_array_length(paths) > 10 THEN RAISE EXCEPTION 'Attach at most ten files to one entry.'; END IF;

  IF mode = 'edit' THEN
    act := btrim(coalesce(_change->>'activity', original.activity));
    day := coalesce(nullif(_change->>'entryDate', '')::date, original.entry_date);
    mins := coalesce(nullif(_change->>'minutes', '')::integer, original.minutes);
  ELSE
    act := original.activity; day := original.entry_date; mins := original.minutes;
  END IF;
  note := nullif(btrim(coalesce(_change->>'note', '')), '');
  IF mins IS NULL OR mins NOT BETWEEN 1 AND 1440 THEN RAISE EXCEPTION 'Enter the time you spent, up to 24 hours.'; END IF;
  IF length(coalesce(act, '')) < 3 THEN RAISE EXCEPTION 'What did you do? needs at least 3 characters.'; END IF;
  IF length(act) > 2000 THEN RAISE EXCEPTION 'What did you do? can be up to 2,000 characters.'; END IF;
  IF day IS NULL OR NOT isfinite(day) OR day > private.business_today() THEN RAISE EXCEPTION 'Choose a date no later than today.'; END IF;
  IF note IS NOT NULL AND length(note) > 1000 THEN RAISE EXCEPTION 'Keep your note under 1,000 characters.'; END IF;
  IF original.review_id IS NOT NULL THEN
    SELECT * INTO review FROM public.owner_reviews WHERE id = original.review_id;
    IF FOUND AND review.available_from IS NOT NULL AND day < review.available_from::date THEN
      RAISE EXCEPTION 'Choose a date on or after the day this was sent to you.';
    END IF;
  END IF;

  IF mins IS DISTINCT FROM original.minutes THEN changed := array_append(changed, 'time'); END IF;
  IF day IS DISTINCT FROM original.entry_date THEN changed := array_append(changed, 'date'); END IF;
  IF act IS DISTINCT FROM original.activity THEN changed := array_append(changed, 'description'); END IF;
  IF note IS NOT NULL THEN changed := array_append(changed, 'note'); END IF;
  IF paths IS DISTINCT FROM old_paths THEN changed := array_append(changed, 'files'); END IF;
  IF cardinality(changed) = 0 THEN
    RAISE EXCEPTION '%', CASE WHEN mode = 'add' THEN 'Add a note or a file first.' ELSE 'Nothing changed.' END;
  END IF;

  -- Double save guard (Nov 21): the same date, minutes and description saved in the last 10 minutes
  -- (other than this entry and the versions before it) is already on file.
  IF private.owner_time_recent_repeat(program.id, uid, day, mins, act, note, original.id) THEN
    RAISE EXCEPTION 'Already saved.';
  END IF;
  comments := original.comments;
  IF note IS NOT NULL THEN
    comments := concat_ws(E'\n\n', nullif(comments, ''), 'Added ' || to_char(private.business_today(), 'Mon FMDD') || ': ' || note);
  END IF;
  IF length(coalesce(comments, '')) > 4000 THEN RAISE EXCEPTION 'This entry has too many notes. Start a new entry instead.'; END IF;
  reason := CASE WHEN mode = 'add' THEN 'Homeowner added more' ELSE 'Homeowner edited the entry' END;

  INSERT INTO public.owner_time_entries(program_id, owner_user_id, phase, entry_date, minutes, activity, activity_category, output,
      decision_outcome, materials_reviewed, attachment_path, attachment_paths, comments, review_id, ticket_id, amends_entry_id,
      correction_reason, review_status, attested, is_demo)
  VALUES (original.program_id, original.owner_user_id, original.phase, day, mins, act, original.activity_category, original.output,
      original.decision_outcome, original.materials_reviewed, paths->>0, paths, comments, original.review_id, original.ticket_id, original.id,
      reason, 'submitted', true, original.is_demo)
  RETURNING id INTO new_id;
  INSERT INTO public.owner_time_entry_properties(entry_id, property_id)
    SELECT new_id, property_id FROM public.owner_time_entry_properties WHERE entry_id = original.id ORDER BY property_id;
  SELECT property_id INTO home FROM public.owner_time_entry_properties WHERE entry_id = new_id ORDER BY property_id LIMIT 1;
  UPDATE public.owner_programs SET last_owner_activity_at = now() WHERE id = program.id;
  INSERT INTO public.owner_program_events(program_id, entry_id, review_id, kind, summary, actor_id, previous_value, new_value, reason, detail)
  VALUES (program.id, new_id, original.review_id, 'time_entry', reason || ': ' || act, uid, original.minutes::text, mins::text, reason,
    jsonb_build_object('correctionOf', original.id, 'homeownerUpdate', true, 'changed', to_jsonb(changed),
      'wasReviewed', original.reviewed_at IS NOT NULL, 'attachmentCount', jsonb_array_length(paths),
      'propertyIds', coalesce((SELECT jsonb_agg(property_id ORDER BY property_id) FROM public.owner_time_entry_properties WHERE entry_id = new_id), '[]'::jsonb)));
  label := to_char(day, 'Mon FMDD');
  PERFORM private.record_homeowner_update(program.id, home, 'hours', new_id, 'Hours on ' || label, NULL,
    reason || ' for ' || label || ': ' || left(act, 200),
    CASE WHEN mode = 'add' THEN 'I added more to my hours for ' ELSE 'I updated my hours for ' END || label || ': ' || left(act, 200) || '.');
  RETURN new_id;
EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'The program or entry is being updated. Refresh and try again.';
END $function$;

CREATE OR REPLACE FUNCTION public.save_owner_card_work(_save jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
DECLARE uid uuid:=auth.uid(); prog public.owner_programs; pc public.ao_home_plan_cards; r public.owner_reviews;
 w public.work_items; ap public.approvals; old public.owner_work_saves; receipt public.owner_work_saves;
 sid uuid:=(_save->>'saveKey')::uuid; pid uuid:=(_save->>'programId')::uuid;
 card uuid:=nullif(_save->>'cardId','')::uuid; src text:=coalesce(_save->>'source','work');
 eid uuid; rid uuid; mins integer:=coalesce((_save->>'minutes')::integer,0);
 vals jsonb:=coalesce(_save->'values','{}'::jsonb); paths jsonb:=coalesce(_save->'paths','[]'::jsonb);
 files jsonb:=coalesce(_save->'files','[]'::jsonb); homes uuid[]; act text:=coalesce(_save->>'activity','');
 phase text; title text:='Added work'; issue boolean:=false; tmp uuid; old_entry uuid;
BEGIN
 prog:=private.lock_owner_time_program(pid,uid,false,card IS NULL);
 PERFORM pg_advisory_xact_lock(hashtextextended('owner-work-save:'||sid::text,0));
 SELECT * INTO receipt FROM public.owner_work_saves WHERE id=sid;
 IF FOUND THEN
  IF receipt.actor_id IS DISTINCT FROM uid OR receipt.program_id IS DISTINCT FROM pid THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
  RETURN receipt.id;
 END IF;
 homes:=ARRAY(SELECT jsonb_array_elements_text(coalesce(_save->'propertyIds','[]'::jsonb))::uuid);
 IF card IS NOT NULL THEN
  IF src='plan' THEN
   SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=card AND program_id=pid FOR UPDATE;
   IF NOT FOUND OR NOT private.owner_current_property_for_actor(uid,pc.property_id,pid) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
   rid:=pc.owner_review_id; homes:=ARRAY[pc.property_id];
   SELECT c.title INTO title FROM public.ao_library_cards c WHERE c.id=pc.card_id;
  ELSIF src='review' THEN
   SELECT * INTO r FROM public.owner_reviews WHERE id=card AND program_id=pid FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
   rid:=r.id; title:=r.title;
  ELSIF src='opportunity' THEN
   SELECT * INTO w FROM public.work_items WHERE id=card;
   IF NOT FOUND OR NOT private.owner_current_property_for_actor(uid,w.property_id,pid) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
   title:=w.title; homes:=ARRAY[w.property_id];
  ELSIF src IN ('approval','action') THEN
   SELECT * INTO ap FROM public.approvals WHERE id=card;
   IF NOT FOUND OR NOT private.owner_current_property_for_actor(uid,ap.property_id,pid) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
   title:=ap.title; homes:=ARRAY[ap.property_id];
  END IF;
 END IF;
 IF nullif(_save->>'editSaveId','') IS NOT NULL THEN
  SELECT * INTO old FROM public.owner_work_saves WHERE id=(_save->>'editSaveId')::uuid FOR UPDATE;
  IF NOT FOUND OR old.actor_id IS DISTINCT FROM uid OR old.program_id IS DISTINCT FROM pid THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
  old_entry:=old.entry_id;
 ELSIF nullif(_save->>'editEntryId','') IS NOT NULL THEN old_entry:=(_save->>'editEntryId')::uuid;
 END IF;
 issue:=card IS NOT NULL AND (rid IS NULL AND src IN ('plan','review'));
 IF rid IS NOT NULL THEN SELECT * INTO r FROM public.owner_reviews WHERE id=rid; END IF;
 phase:=CASE WHEN r.phase IN ('onboarding','ongoing') THEN r.phase ELSE coalesce(_save->>'phase','ongoing') END;
 -- A receipt is the replay key and card link, never a second hour total.
 INSERT INTO public.owner_work_saves(id,program_id,actor_id,source,card_id,title,field_values,files,property_ids,supersedes,flagged)
 VALUES(sid,pid,uid,src,card,coalesce(title,'Added work'),vals,files,homes,old.id,issue);
 IF mins>0 THEN
  IF old_entry IS NOT NULL THEN
   IF EXISTS(SELECT 1 FROM public.owner_time_entries e WHERE e.id=old_entry AND e.owner_user_id=uid AND e.activity=act AND e.minutes=mins AND e.entry_date=(_save->>'entryDate')::date) AND jsonb_array_length(paths)=0 THEN eid:=old_entry;
   ELSE eid:=public.owner_update_time_entry(old_entry,jsonb_build_object('mode','edit','activity',act,'entryDate',_save->>'entryDate','minutes',mins,'addPaths',paths)); END IF;
  ELSE
   -- Invalid legacy scope is flagged, not guessed; preserve the exact card link in the receipt.
   IF rid IS NOT NULL AND (r.task_type NOT IN ('property_specific','multi_property','program_wide') OR r.task_type IS NULL OR r.status NOT IN ('awaiting_owner','answered','returned')) THEN issue:=true; rid:=NULL; END IF;
   eid:=public.log_owner_time_entry(jsonb_build_object('programId',pid,'phase',phase,'entryDate',_save->>'entryDate','minutes',mins,
    'activity',CASE WHEN length(trim(act))>=3 THEN act ELSE coalesce(title,'Added work') END,
    'confirmed',true,'reviewId',rid,'ticketId',CASE WHEN rid IS NOT NULL THEN r.ticket_id ELSE NULL END,
    'attachmentPaths',paths,'attachmentPath',paths->>0,'cardSaveKey',sid),homes);
   IF length(trim(act))<3 THEN issue:=true; END IF;
  END IF;
  UPDATE public.owner_work_saves SET entry_id=eid,flagged=issue WHERE id=sid;
  IF issue THEN UPDATE public.owner_time_entries SET flagged=true WHERE id=eid; END IF;
 END IF;
 IF card IS NOT NULL AND coalesce(_save->>'mode','save')<>'add' THEN
  IF src='plan' THEN
   IF pc.owner_completed_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.ao_contributions c WHERE c.plan_card_id=card) THEN tmp:=public.ao_submit_card(card,vals,files);
   ELSE
    IF NOT EXISTS(SELECT 1 FROM public.ao_contributions c WHERE c.plan_card_id=card AND c.field_values=vals AND c.files=files) THEN
     tmp:=public.ao_edit_card_answer(card,vals,files);
    END IF;
   END IF;
  ELSIF src='review' THEN
   IF nullif(_save->>'approvalId','') IS NOT NULL AND nullif(_save->>'decision','') IS NOT NULL AND nullif(_save->>'publicationId','') IS NOT NULL THEN
    SELECT * INTO ap FROM public.approvals WHERE id=(_save->>'approvalId')::uuid;
    IF NOT FOUND OR NOT private.owner_current_property_for_actor(uid,ap.property_id,pid) THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501'; END IF;
    IF ap.status='pending' THEN PERFORM public.respond_owner_approval(ap.id,(_save->>'publicationId')::uuid,ap.updated_at,(_save->>'decision') IN ('yes','approved','authorize'),act); END IF;
   END IF;
   IF r.status IN ('awaiting_owner','returned') THEN
    tmp:=public.respond_owner_review(card,r.updated_at,CASE WHEN r.auto_ticket THEN 'acknowledged' ELSE coalesce(nullif(_save->>'decision',''),'acknowledged') END,act,r.owner_update_revision);
   ELSIF nullif(act,'') IS NOT NULL THEN tmp:=public.owner_item_add(card,act); END IF;
  ELSIF src='opportunity' THEN
   IF nullif(_save->>'decision','') IS NOT NULL THEN
    PERFORM public.respond_owner_opportunity(card,'decision',_save->>'decision',act);
   ELSIF 'feedback'=ANY(w.response_types) THEN
    PERFORM public.respond_owner_opportunity(card,'feedback',NULL,act);
   ELSE PERFORM public.complete_owner_opportunity(card); END IF;
  ELSIF src IN ('approval','action') AND ap.status='pending' AND nullif(_save->>'decision','') IS NOT NULL AND nullif(_save->>'publicationId','') IS NOT NULL THEN
   PERFORM public.respond_owner_approval(card,(_save->>'publicationId')::uuid,ap.updated_at,(_save->>'decision') IN ('yes','approved','authorize'),act);
  ELSE issue:=true; UPDATE public.owner_work_saves SET flagged=true WHERE id=sid;
  END IF;
 END IF;
 IF coalesce((_save->>'closeSeries')::boolean,false) THEN
  IF src<>'plan' OR card IS NULL THEN RAISE EXCEPTION 'Only a meeting series can be closed here.'; END IF;
  PERFORM public.ao_close_meeting_series(card);
 END IF;
 RETURN sid;
END $function$;

CREATE OR REPLACE FUNCTION public.read_owner_work_history(_program uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result jsonb; owner_access boolean:=private.owner_program_readable(auth.uid(),_program,false);
BEGIN
 IF NOT (coalesce(owner_access,false) OR private.is_staff(auth.uid())) OR (private.is_synthetic_account() AND NOT EXISTS(SELECT 1 FROM public.owner_programs WHERE id=_program AND is_demo)) THEN
  RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
 END IF;
 WITH hours AS (
  SELECT e.*,EXISTS(SELECT 1 FROM public.owner_time_entries x WHERE x.amends_entry_id=e.id AND x.archived_at IS NULL) AS superseded
  FROM public.owner_time_entries e JOIN public.owner_programs p ON p.id=e.program_id
  WHERE e.program_id=_program AND e.is_demo=p.is_demo AND e.archived_at IS NULL
 ), rows AS (
 SELECT jsonb_build_object('id',e.id,'entryId',e.id,'reviewId',e.review_id,'saveId',s.id,'source',coalesce(s.source,'work'),'cardId',s.card_id,
 'title',coalesce(s.title,e.activity),'kind',CASE WHEN s.card_id IS NOT NULL THEN 'Card' ELSE 'Added work' END,
 'date',e.entry_date,'savedAt',e.created_at,'activity',concat_ws(E'\n',e.activity,nullif(s.field_values->>'link','')),'minutes',e.minutes,'superseded',e.superseded,
 'actorId',e.owner_user_id,'values',coalesce(s.field_values,'{}'::jsonb),'files',coalesce(s.files,'[]'::jsonb),
 'paths',coalesce(e.attachment_paths,'[]'::jsonb),'propertyIds',coalesce((SELECT jsonb_agg(property_id) FROM public.owner_time_entry_properties WHERE entry_id=e.id),'[]'::jsonb),
 'flagged',e.flagged) AS row FROM hours e LEFT JOIN LATERAL(SELECT * FROM public.owner_work_saves z WHERE z.entry_id=e.id ORDER BY saved_at DESC LIMIT 1) s ON true
 UNION ALL
 SELECT jsonb_build_object('id',s.id,'entryId',NULL,'saveId',s.id,'source',s.source,'cardId',s.card_id,'title',s.title,'kind',CASE WHEN s.card_id IS NULL THEN 'Added work' ELSE 'Card' END,
 'date',s.saved_at AT TIME ZONE 'America/Chicago','savedAt',s.saved_at,'activity',concat_ws(E'\n',s.field_values->>'activity',nullif(s.field_values->>'link','')),'minutes',0,
 'superseded',EXISTS(SELECT 1 FROM public.owner_work_saves x WHERE x.supersedes=s.id),'actorId',s.actor_id,'values',s.field_values,'files',s.files,'paths','[]'::jsonb,'propertyIds',to_jsonb(s.property_ids),'flagged',s.flagged)
 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.entry_id IS NULL
 UNION ALL
 SELECT jsonb_build_object('id',c.id,'entryId',NULL,'saveId',NULL,'source','plan','cardId',c.plan_card_id,'title',l.title,'kind','Card',
 'date',c.submitted_at AT TIME ZONE 'America/Chicago','savedAt',c.submitted_at,'activity',coalesce(c.field_values->>'activity',c.field_values::text),'minutes',0,
 'superseded',false,'reviewId',(SELECT pc.owner_review_id FROM public.ao_home_plan_cards pc WHERE pc.id=c.plan_card_id),'actorId',c.submitted_by,'values',c.field_values,'files',c.files,'paths','[]'::jsonb,'propertyIds',jsonb_build_array(c.property_id),'flagged',false)
 FROM public.ao_contributions c JOIN public.ao_library_cards l ON l.id=c.card_id
 WHERE c.program_id=_program AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.source='plan' AND s.card_id=c.plan_card_id)
 UNION ALL
 SELECT jsonb_build_object('id',r.id,'entryId',NULL,'saveId',NULL,'source','review','cardId',r.id,'title',r.title,'kind','Card','date',r.responded_at,
 'savedAt',r.responded_at,'activity',r.owner_response,'minutes',0,'superseded',false,'actorId',NULL,'values','{}'::jsonb,'files','[]'::jsonb,'paths','[]'::jsonb,
 'propertyIds',CASE WHEN r.property_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(r.property_id) END,'flagged',false)
 FROM public.owner_reviews r WHERE r.program_id=_program AND r.responded_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.owner_review_id=r.id)
 AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.card_id=r.id)
 UNION ALL
 SELECT jsonb_build_object('id',w.id,'entryId',NULL,'saveId',NULL,'source','opportunity','cardId',w.id,'title',w.title,'kind','Card',
 'date',coalesce(w.completed_at,w.responded_at),'savedAt',coalesce(w.completed_at,w.responded_at),'activity',coalesce(w.owner_response->-1->>'text',''),
 'minutes',0,'superseded',false,'actorId',NULL,'values','{}'::jsonb,'files','[]'::jsonb,'paths','[]'::jsonb,'propertyIds',jsonb_build_array(w.property_id),'flagged',false)
 FROM public.work_items w WHERE w.program_id=_program AND w.kind='opportunity' AND (w.completed_at IS NOT NULL OR w.responded_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.card_id=w.id)
 ) SELECT coalesce(jsonb_agg(row ORDER BY row->>'savedAt' DESC,row->>'id'),'[]'::jsonb) INTO result FROM rows;
 RETURN result;
END $function$;

DROP FUNCTION private.ao_validate_repeat_source(uuid,uuid,jsonb);
ALTER TABLE public.ao_library_cards DROP CONSTRAINT ao_library_cards_repeat_rule_check;
ALTER TABLE public.ao_library_cards ADD CONSTRAINT ao_library_cards_repeat_rule_check CHECK (
  repeat_rule IN ('once','weekly_manual_close') AND (repeat_rule<>'weekly_manual_close' OR meeting_type='weekly')
);
ALTER TABLE public.owner_work_saves DROP COLUMN work_date;
ALTER TABLE public.ao_contributions DROP COLUMN title_snapshot;
DROP TABLE private.active_owner_year_round_backup;
INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,after_value)
VALUES(NULL,'Admin-approved database change','active_owner_year_round_undone','active_owner_year_round','a6600000-0000-4000-8000-000000000066','Active Owner year-round',jsonb_build_object('restored',true));
