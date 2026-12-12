-- Private implementation called only by the canonical routine save.
CREATE FUNCTION private.record_guest_review_step(_check jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE me uuid:=auth.uid(); review public.guest_feedback; item public.routine_controls;
 operation text:=_check->>'operation'; saved_answers jsonb; progress jsonb; ticket uuid;
 worktype public.work_types; body text; original_ticket public.tickets; already boolean:=false;
BEGIN
 IF me IS NULL OR NOT public.is_internal_staff(me) OR NOT (
  EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=me AND role::text IN ('admin','manager','tech'))
  OR public.holds_functional_role(me,'director_ops')) THEN
  RAISE EXCEPTION 'Only the Operations team can work guest reviews.' USING ERRCODE='42501'; END IF;
 IF operation NOT IN ('guest_review_step','guest_review_ticket','guest_review_close') THEN RAISE EXCEPTION 'Choose a review action.'; END IF;
 SELECT * INTO review FROM public.guest_feedback WHERE id=(_check->>'feedback_id')::uuid FOR UPDATE;
 IF NOT FOUND OR review.feedback_type<>'external_review' THEN RAISE EXCEPTION 'This guest review is unavailable.'; END IF;
 IF private.is_synthetic_account() AND NOT review.is_demo THEN RAISE EXCEPTION 'Test accounts can use test homes only.' USING ERRCODE='42501'; END IF;
 SELECT * INTO item FROM public.routine_controls WHERE kind='guest_review' AND event_key='review:'||review.id FOR UPDATE;
 IF NOT FOUND THEN
  IF review.published_date_known IS FALSE OR review.submitted_at < now()-interval '14 days' THEN RAISE EXCEPTION 'This review is history only.'; END IF;
  INSERT INTO public.routine_controls(kind,event_key,guest_feedback_id,property_id,title,status,due_at,team,assigned_to,created_by,is_demo,answers)
  VALUES('guest_review','review:'||review.id,review.id,review.property_id,'Guest review','in_progress',now(),'guest_experience',me,me,review.is_demo,'{"two_step":{"responded":false,"no_maintenance":false}}') RETURNING * INTO item;
 END IF;
 IF item.property_id IS DISTINCT FROM review.property_id OR item.is_demo IS DISTINCT FROM review.is_demo OR item.guest_feedback_id IS DISTINCT FROM review.id THEN RAISE EXCEPTION 'The review links do not match this home.'; END IF;
 IF item.status IN ('completed','cancelled') THEN
  IF operation='guest_review_close' AND item.status='completed' THEN RETURN jsonb_build_object('routine_id',item.id,'ticket_id',item.follow_up_ticket_id,'already_saved',true); END IF;
  RAISE EXCEPTION 'This review is closed.';
 END IF;
 saved_answers:=coalesce(item.answers,'{}'::jsonb); progress:=coalesce(saved_answers->'two_step','{}'::jsonb); ticket:=item.follow_up_ticket_id;
 IF operation='guest_review_step' THEN
  IF _check->>'field' NOT IN ('responded','no_maintenance') OR jsonb_typeof(_check->'value') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Choose a review step.'; END IF;
  IF _check->>'field'='no_maintenance' AND ticket IS NOT NULL AND (_check->>'value')::boolean THEN RAISE EXCEPTION 'This review already has a maintenance ticket.'; END IF;
  progress:=progress||jsonb_build_object(_check->>'field',(_check->>'value')::boolean);
 ELSIF operation='guest_review_ticket' THEN
  IF review.property_id IS NULL THEN RAISE EXCEPTION 'Link this review to its home first.'; END IF;
  IF _check->>'property_id' IS NOT NULL AND (_check->>'property_id')::uuid IS DISTINCT FROM review.property_id THEN RAISE EXCEPTION 'The ticket must use the review home.'; END IF;
  SELECT * INTO original_ticket FROM public.tickets WHERE linked_feedback_id=review.id AND entry_kind='maintenance' AND archived_at IS NULL ORDER BY created_at,id LIMIT 1;
  IF ticket IS NOT NULL THEN
   SELECT * INTO original_ticket FROM public.tickets WHERE id=ticket;
   IF NOT FOUND OR original_ticket.linked_feedback_id IS DISTINCT FROM review.id OR original_ticket.property_id IS DISTINCT FROM review.property_id OR original_ticket.is_demo IS DISTINCT FROM review.is_demo THEN RAISE EXCEPTION 'The linked ticket does not match this review.'; END IF;
  END IF;
  IF original_ticket.id IS NOT NULL THEN ticket:=original_ticket.id; already:=true;
  ELSE
   body:=nullif(btrim(_check->>'description'),'');
   IF body IS NULL OR length(body)>300 THEN RAISE EXCEPTION 'Add a short maintenance description.'; END IF;
   SELECT * INTO worktype FROM public.work_types WHERE name='Ongoing maintenance' AND active ORDER BY id LIMIT 1;
   IF NOT FOUND THEN RAISE EXCEPTION 'Maintenance: standard is not set up. Ask an Admin.'; END IF;
   INSERT INTO public.tickets(title,description,property_id,work_type_id,category,bucket,functional_role_code,playbook_id,entry_kind,priority,suggested_priority,source_channel,record_type,status,reported_at,acknowledged_at,due_on,created_by,record_owner,accountable_owner,assigned_to,current_action_owner,assignment_source,linked_feedback_id,is_demo)
   VALUES(body,body,review.property_id,worktype.id,coalesce(worktype.category,'other'),worktype.bucket,worktype.functional_role_code,worktype.playbook_id,'maintenance','p2','p2','internal','active_task','open',now(),now(),(now() AT TIME ZONE 'America/Chicago')::date,me,me,me,me,me,'creator',review.id,review.is_demo) RETURNING id INTO ticket;
   INSERT INTO public.ticket_activity(ticket_id,author_id,kind,event_type,body,internal,is_demo) VALUES(ticket,me,'created','created','Created from a guest review.',true,review.is_demo);
  END IF;
  progress:=progress||jsonb_build_object('no_maintenance',false);
 ELSE
  IF NOT coalesce((progress->>'responded')::boolean,false) OR NOT (ticket IS NOT NULL OR coalesce((progress->>'no_maintenance')::boolean,false)) THEN RAISE EXCEPTION 'Respond and handle maintenance before closing this review.'; END IF;
 END IF;
 UPDATE public.routine_controls SET answers=saved_answers||jsonb_build_object('two_step',progress),follow_up_ticket_id=ticket,
  status=CASE WHEN operation='guest_review_close' THEN 'completed' ELSE 'in_progress' END,
  outcome=CASE WHEN operation='guest_review_close' THEN CASE WHEN ticket IS NULL THEN 'looks_good' ELSE 'needs_follow_up' END ELSE outcome END,
  completed_by=CASE WHEN operation='guest_review_close' THEN me ELSE completed_by END,
  completed_at=CASE WHEN operation='guest_review_close' THEN now() ELSE completed_at END WHERE id=item.id;
 RETURN jsonb_build_object('routine_id',item.id,'ticket_id',ticket,'already_saved',already);
END $$;
REVOKE ALL ON FUNCTION private.record_guest_review_step(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.guard_guest_review_steps() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.kind='guest_review' AND NEW.answers ? 'two_step' THEN
  IF NEW.status='completed' AND (NOT coalesce((NEW.answers->'two_step'->>'responded')::boolean,false)
   OR NOT (NEW.follow_up_ticket_id IS NOT NULL OR coalesce((NEW.answers->'two_step'->>'no_maintenance')::boolean,false))) THEN RAISE EXCEPTION 'Respond and handle maintenance before closing this review.'; END IF;
  IF NEW.follow_up_ticket_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.tickets t WHERE t.id=NEW.follow_up_ticket_id AND t.linked_feedback_id=NEW.guest_feedback_id AND t.property_id=NEW.property_id AND t.is_demo=NEW.is_demo) THEN RAISE EXCEPTION 'The linked ticket does not match this review.'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_guest_review_steps() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_guest_review_steps BEFORE INSERT OR UPDATE ON public.routine_controls FOR EACH ROW EXECUTE FUNCTION private.guard_guest_review_steps();
CREATE OR REPLACE FUNCTION public.record_routine_check(_check jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _me uuid := auth.uid();
  _kind text := _check->>'kind';
  _key text := nullif(btrim(coalesce(_check->>'event_key', '')), '');
  _outcome text := _check->>'outcome';
  _answers jsonb := coalesce(_check->'answers', '{}'::jsonb);
  _issue text := nullif(btrim(coalesce(_check->>'issue', '')), '');
  _fix_team text := _check->>'fix_team';
  _notes text := nullif(btrim(coalesce(_check->>'notes', '')), '');
  _link text := nullif(btrim(coalesce(_check->>'link', '')), '');
  _prop uuid := nullif(_check->>'property_id', '')::uuid;
  _feedback uuid := nullif(_check->>'feedback_id', '')::uuid;
  _row public.routine_controls;
  _found boolean;
  _demo boolean;
  _wt_name text;
  _wt public.work_types;
  _ticket uuid;
  _routine uuid;
  _now timestamptz := now();
BEGIN
  IF _check->>'operation' IN ('guest_review_step','guest_review_ticket','guest_review_close') THEN RETURN private.record_guest_review_step(_check); END IF;
  IF _me IS NULL OR NOT public.is_internal_staff(_me) THEN
    RAISE EXCEPTION 'Only staff can record routine work.' USING ERRCODE = '42501';
  END IF;
  IF _kind IN ('checkout', 'cleaning_review') THEN
    RAISE EXCEPTION 'This check is retired. The Departure Review in the Team Queue covers it.';
  END IF;
  IF _kind IS NULL OR _kind NOT IN ('guest_touch_base', 'maintenance_review', 'guest_review', 'survey_review') THEN
    RAISE EXCEPTION 'Choose a check.';
  END IF;
  IF _kind = 'survey_review'
     AND NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'survey_review_check'), false) THEN
    RAISE EXCEPTION 'Survey reviews are not live yet.';
  END IF;
  IF _key IS NULL THEN RAISE EXCEPTION 'This check has no reference. Close the panel and try again.'; END IF;
  IF _outcome IS NULL OR _outcome NOT IN ('looks_good', 'needs_follow_up', 'no_answer', 'not_applicable')
     OR (_outcome = 'no_answer' AND _kind <> 'guest_touch_base') THEN
    RAISE EXCEPTION 'Choose how it went.';
  END IF;
  IF _kind = 'guest_review' AND _outcome <> 'not_applicable' THEN
    IF nullif(btrim(coalesce(_answers->>'reply_text', '')), '') IS NULL THEN
      RAISE EXCEPTION 'Paste what we replied.';
    END IF;
    IF coalesce(_answers->>'posted_on', '') NOT IN ('airbnb', 'ownerrez', 'vrbo', 'booking_com', 'other') THEN
      RAISE EXCEPTION 'Choose where you posted it.';
    END IF;
    IF _answers->>'repeat_issue' IS NOT NULL AND _answers->>'repeat_issue' NOT IN ('no', 'yes') THEN
      RAISE EXCEPTION 'Answer whether this is a repeat issue at this home.';
    END IF;
  END IF;
  IF _outcome = 'needs_follow_up' THEN
    IF _issue IS NULL THEN RAISE EXCEPTION 'Say what needs fixing.'; END IF;
    IF coalesce(_fix_team, '') NOT IN ('guest_experience', 'property_operations') THEN
      RAISE EXCEPTION 'Choose which team should fix it.';
    END IF;
  END IF;

  SELECT * INTO _row FROM public.routine_controls WHERE kind = _kind AND event_key = _key FOR UPDATE;
  _found := FOUND;
  IF _found AND _row.status = 'completed' THEN
    RETURN jsonb_build_object('routine_id', _row.id, 'ticket_id', _row.follow_up_ticket_id, 'already_saved', true);
  END IF;
  IF _found AND _row.status = 'cancelled' THEN
    RAISE EXCEPTION 'This check was closed. Choose another one.';
  END IF;

  _prop := coalesce(CASE WHEN _found THEN _row.property_id END, _prop);
  _demo := CASE WHEN _found THEN _row.is_demo
                ELSE coalesce((SELECT p.is_demo FROM public.properties p WHERE p.id = _prop), false)
                     OR coalesce((_check->>'is_demo')::boolean, false) END;

  -- One rule: which ticket type a found issue opens, by check and team.
  IF _outcome = 'needs_follow_up' THEN
    _wt_name := CASE
      WHEN _kind = 'maintenance_review' AND _fix_team = 'property_operations' THEN 'Maintenance and landscaping work-order review'
      WHEN _kind IN ('guest_review', 'survey_review') AND _fix_team = 'guest_experience' THEN 'Guest review, survey and rating logs'
      WHEN _fix_team = 'guest_experience' THEN 'Current or past guest request'
      ELSE 'Ongoing maintenance'
    END;
    SELECT * INTO _wt FROM public.work_types WHERE name = _wt_name AND active LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The ticket type for this check is missing. Ask an Admin.';
    END IF;

    INSERT INTO public.tickets(
      title, description, property_id, work_type_id, functional_role_code, category, bucket,
      priority, suggested_priority, source_channel, record_type, entry_kind, status,
      reported_at, acknowledged_at, response_due_at, action_due_at, due_at,
      created_by, record_owner, accountable_owner, guest_name, guest_in_residence,
      linked_feedback_id, is_demo)
    VALUES (
      left(coalesce(nullif(btrim(_check->>'ticket_title'), ''), _issue), 200),
      coalesce(nullif(btrim(_check->>'ticket_description'), ''), _issue),
      _prop, _wt.id, _wt.functional_role_code, coalesce(_wt.category, 'other'), _wt.bucket,
      coalesce(_wt.default_priority, 'p3'), coalesce(_wt.default_priority, 'p3'), 'internal', 'active_task', 'ops', 'open',
      _now, _now,
      _now + make_interval(mins => coalesce(_wt.response_minutes, 120)),
      _now + make_interval(mins => coalesce(_wt.action_start_minutes, 480)),
      _now + make_interval(mins => coalesce(_wt.action_start_minutes, 480)),
      _me, _me, _me,
      coalesce(nullif(btrim(_check->>'guest_name'), ''), CASE WHEN _found THEN _row.guest_name END),
      _kind = 'guest_touch_base',
      CASE WHEN _kind = 'guest_review' THEN _feedback END,
      _demo)
    RETURNING id INTO _ticket;
  END IF;

  IF _found THEN
    UPDATE public.routine_controls SET
      status = 'completed', outcome = _outcome, findings = _issue,
      notes = coalesce(nullif(btrim(coalesce(_check->>'summary', '')), ''), _notes),
      answers = _answers, evidence_urls = CASE WHEN _link IS NULL THEN evidence_urls ELSE array_append(evidence_urls, _link) END,
      completed_by = _me, completed_at = _now, assigned_to = coalesce(assigned_to, _me),
      property_id = _prop, follow_up_ticket_id = coalesce(_ticket, follow_up_ticket_id),
      guest_feedback_id = coalesce(guest_feedback_id, _feedback)
    WHERE id = _row.id
    RETURNING id INTO _routine;
  ELSE
    INSERT INTO public.routine_controls(
      kind, event_key, property_id, title, guest_name, status, outcome, findings, notes, answers,
      evidence_urls, due_at, team, assigned_to, created_by, completed_by, completed_at,
      follow_up_ticket_id, guest_feedback_id, is_demo)
    VALUES (
      _kind, _key, _prop, left(coalesce(nullif(btrim(_check->>'title'), ''), 'Routine check'), 200),
      nullif(btrim(coalesce(_check->>'guest_name', '')), ''), 'completed', _outcome, _issue,
      coalesce(nullif(btrim(coalesce(_check->>'summary', '')), ''), _notes), _answers,
      CASE WHEN _link IS NULL THEN '{}'::text[] ELSE ARRAY[_link] END, _now,
      CASE WHEN _kind = 'maintenance_review' THEN 'property_operations' ELSE 'guest_experience' END,
      _me, _me, _me, _now, _ticket, _feedback, _demo)
    RETURNING id INTO _routine;
  END IF;

  IF _ticket IS NOT NULL THEN
    INSERT INTO public.ticket_activity(ticket_id, author_id, kind, event_type, body, internal, is_demo)
    VALUES (_ticket, _me, 'status', 'routine_follow_up',
            'Opened from a routine check so the issue is not lost.', true, _demo);
  END IF;

  RETURN jsonb_build_object('routine_id', _routine, 'ticket_id', _ticket, 'already_saved', false);
END $function$;

INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_label,reason,after_value) VALUES('98bd6696-4018-4965-b645-0471c5ae3925','Admin','guest_review_ticket_linking.apply','function','Guest review progress and Ticket linking','Atomic review progress, closure and maintenance Ticket links; existing routine behavior retained.',jsonb_build_object('existingRowsChanged',0));
