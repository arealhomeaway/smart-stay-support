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
  VALUES (prog, t.property_id, 'onboarding', 'onboarding',
    left(coalesce(nullif(btrim(current_setting('resolve.owner_send_title', true)), ''), t.title), 200), btrim(_note), 'awaiting_owner', 'onboarding',
    'review_comment', CASE WHEN slot IS NULL THEN t.id END, _respond_by, now(), coalesce(t.is_demo, false), uid, 'property_specific')
  RETURNING id INTO rid;
  INSERT INTO public.owner_item_task_sends(review_id, task_id, property_id, program_id, sent_by, note, is_demo)
    VALUES (rid, t.id, t.property_id, prog, uid, btrim(_note), coalesce(t.is_demo, false));
  UPDATE public.onboarding_tasks SET status = 'complete', completed_at = now(), completed_by = uid,
    evidence_note = 'Sent to the homeowner in their portal: ' || left(btrim(_note), 300)
   WHERE id = t.id;
  INSERT INTO public.audit_log(actor_id, action, entity_type, entity_id, entity_label, after_value)
    VALUES (uid, 'owner_task_sent', 'onboarding_task', t.id, t.title,
            jsonb_build_object('ownerItem', rid, 'respondBy', _respond_by, 'taskCompleted', true,
              'ownerTitle', nullif(btrim(current_setting('resolve.owner_send_title', true)), '')));
  RETURN jsonb_build_object('sent', true, 'review_id', rid, 'completed', true);
END $function$;


-- Staff choose the homeowner-facing title; every check above still runs once.
CREATE FUNCTION public.send_task_to_owner_item_titled(_task_id uuid, _note text, _respond_by date, _title text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
DECLARE res jsonb;
BEGIN
  IF length(btrim(coalesce(_title, ''))) < 3 OR length(_title) > 200 THEN RAISE EXCEPTION 'Write a card title of 3 to 200 characters.'; END IF;
  PERFORM set_config('resolve.owner_send_title', btrim(_title), true);
  res := public.send_task_to_owner_item(_task_id, _note, _respond_by);
  PERFORM set_config('resolve.owner_send_title', '', true);
  RETURN res;
END $function$;
REVOKE ALL ON FUNCTION public.send_task_to_owner_item_titled(uuid, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_task_to_owner_item_titled(uuid, text, date, text) TO authenticated, service_role;
