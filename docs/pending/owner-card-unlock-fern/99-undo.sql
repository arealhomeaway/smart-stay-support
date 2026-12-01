-- Undo owner-card-unlock-fern. Restores captured Fern values before restoring captured functions.
DO $undo$
DECLARE prev_release text; prev_send text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.owner_item_task_sends
    WHERE task_id='ded2d937-5ec5-4fc1-899a-40986fce57aa'
      AND review_id='968f191d-e8a9-4402-aa59-1896e7f891ca') THEN
    RAISE EXCEPTION 'Undo refused: the Fern send record is not on the catalog card.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.owner_reviews
    WHERE id='968f191d-e8a9-4402-aa59-1896e7f891ca' AND status='awaiting_owner'
      AND closed_at IS NULL AND archived_at IS NULL AND responded_at IS NULL) THEN
    RAISE EXCEPTION 'Undo refused: the Fern catalog card changed after the cleanup.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.owner_reviews
    WHERE id='01be095a-f595-4ce6-a718-4bb01ff40c13' AND status='closed' AND archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Undo refused: the Fern duplicate is no longer in its archived cleanup state.';
  END IF;

  prev_release := current_setting('resolve.owner_release_batch', true);
  prev_send := current_setting('resolve.owner_task_card_send', true);
  PERFORM set_config('resolve.owner_release_batch', 'on', true);
  PERFORM set_config('resolve.owner_task_card_send', 'on', true);

  UPDATE public.owner_item_task_sends SET review_id='01be095a-f595-4ce6-a718-4bb01ff40c13'
  WHERE task_id='ded2d937-5ec5-4fc1-899a-40986fce57aa'
    AND review_id='968f191d-e8a9-4402-aa59-1896e7f891ca';

  UPDATE public.owner_reviews SET status='closed', closed_at='2026-11-23 15:00:12.59385+00',
    outcome='Owner opportunity expired, ARHA completed',
    recommendation='Invoices that need a homeowner decision must be resolved for furnishing to continue on schedule.',
    respond_by='2026-11-20', available_from='2026-11-18 00:11:53.480384+00', staff_context=NULL, updated_at=now()
  WHERE id='968f191d-e8a9-4402-aa59-1896e7f891ca';

  UPDATE public.ao_home_plan_cards SET join_outcome='locked',
    unlocked_at='2026-11-18 00:11:53.480384+00', unlocked_by='40de2f41-5596-4ec1-98d7-29e16549a25f',
    deadline_at='2026-11-20 23:00:00+00', reminder_at='2026-11-19 23:00:00+00',
    cutoff_at='2026-11-23 15:00:00+00', reminder_sent_at='2026-11-19 23:00:08.597267+00',
    expired_at='2026-11-23 15:00:12.59385+00'
  WHERE id='93949ada-2aea-4322-9c86-2555d3e2a0a8'
    AND owner_review_id='968f191d-e8a9-4402-aa59-1896e7f891ca';

  UPDATE public.owner_reviews SET status='awaiting_owner', archived_at=NULL, closed_at=NULL, updated_at=now()
  WHERE id='01be095a-f595-4ce6-a718-4bb01ff40c13';

  INSERT INTO public.audit_log(actor_id, actor_label, action, entity_type, entity_id, entity_label, reason, after_value)
  VALUES (NULL, 'Admin approved data cleanup', 'owner_card_cleanup_fern_undo', 'onboarding_task',
    'ded2d937-5ec5-4fc1-899a-40986fce57aa', 'Share the first onboarding invoice with the Active Owner',
    'Restore the captured Fern card, plan card and send record values.',
    jsonb_build_object('catalogCardStatus', 'closed', 'duplicateCardStatus', 'awaiting_owner',
      'duplicateArchived', false, 'sendReviewId', '01be095a-f595-4ce6-a718-4bb01ff40c13'));

  PERFORM set_config('resolve.owner_release_batch', coalesce(prev_release, ''), true);
  PERFORM set_config('resolve.owner_task_card_send', coalesce(prev_send, ''), true);
END $undo$;

CREATE OR REPLACE FUNCTION private.guard_owner_lifecycle_writes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE trusted boolean:=current_user=(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid='public.change_owner_program(uuid,uuid,text,uuid,date,jsonb,text,text,text)'::regprocedure);
 changed boolean; review public.owner_reviews;
 wording_keys text[]:=ARRAY['title','business_question','recommendation','evidence','impact','outcome','photos','attachment_path','owner_action_type','decision_path']; BEGIN
 IF TG_TABLE_NAME='owner_programs' THEN
  IF TG_OP='UPDATE' AND OLD.completion_report IS NOT NULL AND (NEW.completion_report IS DISTINCT FROM OLD.completion_report OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
   OR NEW.completed_by IS DISTINCT FROM OLD.completed_by OR NEW.status IS DISTINCT FROM OLD.status) THEN RAISE EXCEPTION 'The saved closeout report and completed lifecycle are immutable.'; END IF;
  IF TG_OP='UPDATE' AND (NEW.owner_record_id IS DISTINCT FROM OLD.owner_record_id OR NEW.property_id IS DISTINCT FROM OLD.property_id OR NEW.is_demo IS DISTINCT FROM OLD.is_demo)
   AND (OLD.owner_record_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.owner_program_events e WHERE e.program_id=OLD.id)) THEN RAISE EXCEPTION 'Preserve the program canonical Owner, original Property and demo identity.'; END IF;
  IF TG_OP='UPDATE' THEN
   changed:=(to_jsonb(NEW)-ARRAY['updated_at','report_version','last_owner_activity_at','notify_email','notify_sms_p1','notify_push','owner_phone','owner_user_id'])
    IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['updated_at','report_version','last_owner_activity_at','notify_email','notify_sms_p1','notify_push','owner_phone','owner_user_id']);
  ELSE changed:=true; END IF;
  IF TG_OP='DELETE' AND NOT(OLD.is_demo AND trusted AND coalesce(public.has_role(auth.uid(),'admin'),false)) THEN RAISE EXCEPTION 'Retain program history; archive through a reviewed lifecycle action.'; END IF;
  IF changed AND NOT trusted THEN RAISE EXCEPTION 'Change owner program lifecycle and setup through the checked atomic actions.'; END IF;
 ELSIF TG_TABLE_NAME='owner_program_properties' THEN
  IF TG_OP='UPDATE' AND (NEW.program_id IS DISTINCT FROM OLD.program_id OR NEW.property_id IS DISTINCT FROM OLD.property_id OR NEW.is_demo IS DISTINCT FROM OLD.is_demo) THEN RAISE EXCEPTION 'Enrollment identity is immutable. Retain its history.'; END IF;
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Remove enrollment without deleting its history.'; END IF;
  IF NOT trusted THEN RAISE EXCEPTION 'Change owner enrollment through the checked atomic actions.'; END IF;
 ELSIF TG_TABLE_NAME='owner_reviews' THEN
  IF TG_OP='UPDATE' AND NEW.auto_ticket IS DISTINCT FROM OLD.auto_ticket THEN RAISE EXCEPTION 'Preserve the published opportunity source and revision model.'; END IF;
  -- Manual/roadmap content is published on insertion and has no revision editor.
  -- Automatic Ticket projections retain their separate immutable update receipts.
  -- ao-guard-engine-fix: the Active Owner card engine (ao_unlock, ao_process_clocks) may set the description and
  -- outcome of the owner item it owns. Only inside those steps (flag set there, transaction-local), only as the
  -- trusted owner, only for an item linked to a home plan card. Every other path and field is checked as before.
  IF TG_OP='UPDATE' AND trusted AND current_setting('resolve.ao_engine_item_update', true)='on'
   AND EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.owner_review_id=OLD.id) THEN
   wording_keys:=array_remove(array_remove(wording_keys,'recommendation'),'outcome');
  END IF;
  IF TG_OP='UPDATE' AND NOT OLD.auto_ticket AND (
   (SELECT jsonb_object_agg(key,value) FROM jsonb_each(to_jsonb(NEW)) WHERE key=ANY(wording_keys))
   IS DISTINCT FROM
   (SELECT jsonb_object_agg(key,value) FROM jsonb_each(to_jsonb(OLD)) WHERE key=ANY(wording_keys))
  ) THEN RAISE EXCEPTION 'Published manual opportunity context is immutable. Preserve the narrative the owner reviewed.'; END IF;
  IF TG_OP IN('UPDATE','DELETE') AND (OLD.responded_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.owner_time_entries t WHERE t.review_id=OLD.id)) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Retain the opportunity and its participation history.'; END IF;
   IF NEW.program_id IS DISTINCT FROM OLD.program_id OR NEW.property_id IS DISTINCT FROM OLD.property_id OR NEW.ticket_id IS DISTINCT FROM OLD.ticket_id
    OR NEW.onboarding_task_id IS DISTINCT FROM OLD.onboarding_task_id OR NEW.template_id IS DISTINCT FROM OLD.template_id OR NEW.is_demo IS DISTINCT FROM OLD.is_demo THEN
    RAISE EXCEPTION 'The source and Property identity of participated opportunities are immutable.';
   END IF;
  END IF;
  IF NOT trusted THEN RAISE EXCEPTION 'Change owner opportunities through the checked atomic actions.'; END IF;
 ELSIF TG_TABLE_NAME='owner_review_properties' THEN
  SELECT * INTO review FROM public.owner_reviews WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.review_id ELSE NEW.review_id END;
  IF review.responded_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.owner_time_entries t WHERE t.review_id=review.id) THEN
   IF TG_OP<>'INSERT' OR NOT EXISTS(SELECT 1 FROM public.owner_review_properties p WHERE p.review_id=NEW.review_id AND p.property_id=NEW.property_id) THEN
    RAISE EXCEPTION 'Retain the Property links of participated opportunities.';
   END IF;
  END IF;
  IF NOT trusted THEN RAISE EXCEPTION 'Change opportunity Property links through the checked atomic actions.'; END IF;
 ELSE
  IF TG_OP IN('UPDATE','DELETE') THEN RAISE EXCEPTION 'Owner program history is immutable.'; END IF;
  IF NEW.kind IN('program_created','property_added','property_removed','closing_confirmed','program_updated','status_changed','roadmap_seeded','opportunity_created','opportunity_closed','program_completed','program_activated')
   AND NOT trusted THEN RAISE EXCEPTION 'Record lifecycle history through the checked atomic action.'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.send_task_to_owner_item(_task_id uuid, _note text, _respond_by date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private'
AS $function$
DECLARE uid uuid := auth.uid(); t public.onboarding_tasks; pr public.onboarding_projects; hp jsonb; prog uuid;
  rid uuid; slot uuid; today date := (now() AT TIME ZONE 'America/Chicago')::date;
BEGIN
  SELECT * INTO t FROM public.onboarding_tasks WHERE id = _task_id AND archived_at IS NULL FOR UPDATE;
  IF uid IS NULL OR t.id IS NULL OR NOT coalesce(private.is_onboarding_staff(uid), false) THEN RAISE EXCEPTION 'That task is not available.'; END IF;
  IF coalesce(private.is_synthetic_account(), false) AND NOT coalesce(t.is_demo, false) THEN RAISE EXCEPTION 'That task is not available.'; END IF;
  SELECT * INTO pr FROM public.onboarding_projects WHERE property_id = t.property_id AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 1;
  IF NOT coalesce(private.is_onboarding_leader(uid) OR t.assigned_to = uid OR pr.project_manager = uid OR pr.director = uid, false) THEN
    RAISE EXCEPTION 'Only the person on this task or the home''s project lead can send it.';
  END IF;
  IF t.status = 'complete' THEN RAISE EXCEPTION 'This task is already complete.'; END IF;
  IF private.onboarding_work_locked(ARRAY[t.property_id]) THEN
    RAISE EXCEPTION 'Return the handoff before changing its onboarding work; accepted work is retained in history.';
  END IF;
  IF length(btrim(coalesce(_note, ''))) < 5 OR length(_note) > 2000 THEN RAISE EXCEPTION 'Write what you are asking the homeowner, at least a sentence.'; END IF;
  IF _respond_by IS NOT NULL AND _respond_by < today THEN RAISE EXCEPTION 'Choose an answer by date of today or later.'; END IF;
  hp := private.ao_home_program(t.property_id);
  IF hp ? 'reason' THEN RETURN jsonb_build_object('sent', false, 'reason', hp ->> 'reason'); END IF;
  prog := (hp ->> 'program_id')::uuid;
  SELECT id INTO slot FROM public.owner_reviews WHERE onboarding_task_id = t.id;
  INSERT INTO public.owner_reviews(program_id, property_id, phase, stage, title, recommendation, status, source_type,
    owner_action_type, onboarding_task_id, respond_by, available_from, is_demo, created_by, task_type)
  VALUES (prog, t.property_id, 'onboarding', 'onboarding', left(t.title, 200), btrim(_note), 'awaiting_owner', 'onboarding',
    'review_comment', CASE WHEN slot IS NULL THEN t.id END, _respond_by, now(), coalesce(t.is_demo, false), uid, 'property_specific')
  RETURNING id INTO rid;
  INSERT INTO public.owner_item_task_sends(review_id, task_id, property_id, program_id, sent_by, note, is_demo)
    VALUES (rid, t.id, t.property_id, prog, uid, btrim(_note), coalesce(t.is_demo, false));
  UPDATE public.onboarding_tasks SET status = 'complete', completed_at = now(), completed_by = uid,
    evidence_note = 'Sent to the homeowner in their portal: ' || left(btrim(_note), 300)
   WHERE id = t.id;
  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_id, entity_label, after_value)
    VALUES (uid, 'owner_task_sent', 'onboarding_task', t.id, t.title,
            jsonb_build_object('ownerItem', rid, 'respondBy', _respond_by, 'taskCompleted', true));
  RETURN jsonb_build_object('sent', true, 'review_id', rid, 'completed', true);
END $function$;
