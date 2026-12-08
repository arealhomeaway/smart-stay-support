-- Active Owner optional meeting cards. Staged only; apply after Emily's exact approval.
BEGIN;

ALTER TABLE public.ao_library_cards
  ADD COLUMN meeting_type text,
  ADD COLUMN repeat_rule text NOT NULL DEFAULT 'once';
ALTER TABLE public.ao_library_cards
  ADD CONSTRAINT ao_library_cards_meeting_type_check CHECK (meeting_type IS NULL OR meeting_type IN ('intro','co_host_collaboration','post_handoff','pricing','weekly','mtr_transition')),
  ADD CONSTRAINT ao_library_cards_repeat_rule_check CHECK (repeat_rule IN ('once','weekly_manual_close') AND (repeat_rule='once' OR meeting_type='weekly'));

DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ao_library_cards WHERE code IN ('A60','A61','A62','A63','A64','A65')) THEN
    RAISE EXCEPTION 'One or more meeting cards already exist. Stop and inspect before applying.';
  END IF;
  IF (SELECT count(*) FROM public.ao_library_cards WHERE code='A31' AND status='released' AND retired_at IS NULL AND version=4 AND updated_by='98bd6696-4018-4965-b645-0471c5ae3925' AND updated_at='2026-11-06 18:12:19.183343+00') <> 1
     OR (SELECT count(*) FROM public.ao_library_cards WHERE code='A33' AND status='released' AND retired_at IS NULL AND version=3 AND updated_by='98bd6696-4018-4965-b645-0471c5ae3925' AND updated_at='2026-11-04 00:44:45.994129+00') <> 1 THEN
    RAISE EXCEPTION 'The predecessor meeting cards changed. Stop and inspect before applying.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ao_library_card_history h JOIN public.ao_library_cards c ON c.id=h.card_id WHERE (c.code='A31' AND h.version=5) OR (c.code='A33' AND h.version=4)) THEN
    RAISE EXCEPTION 'The predecessor history changed. Stop and inspect before applying.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id
             WHERE c.code IN ('A31','A33') AND (pc.owner_completed_at IS NOT NULL OR pc.unlocked_at IS NOT NULL OR pc.expired_at IS NOT NULL OR pc.covered_reason IS NOT NULL OR pc.covered_source IS NOT NULL OR pc.covered_item_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'A predecessor meeting card has started, finished or been covered. Stop and preserve its history.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id
             WHERE c.code IN ('A31','A33') AND (
               EXISTS(SELECT 1 FROM public.ao_contributions x WHERE x.plan_card_id=pc.id) OR
               EXISTS(SELECT 1 FROM public.owner_time_entries x WHERE x.review_id=pc.owner_review_id) OR
               EXISTS(SELECT 1 FROM public.owner_request_messages x WHERE x.review_id=pc.owner_review_id))) THEN
    RAISE EXCEPTION 'A predecessor meeting card has homeowner history. Stop and preserve it.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.owner_reviews r JOIN public.ao_home_plan_cards pc ON pc.owner_review_id=r.id JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE c.code IN ('A31','A33') AND r.archived_at IS NOT NULL) THEN
    RAISE EXCEPTION 'A predecessor owner item is already archived. Stop and inspect before applying.';
  END IF;
END $guard$;

INSERT INTO public.ao_library_cards
  (code,status,title,card_group,event_triggered,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
   opens_text,deadline_text,cutoff_rule,takeover_text,required_output,documentation_note,output_fields,
   est_hours_min,est_hours_max,what_text,why_text,how_text,meeting_type,repeat_rule)
VALUES
('A60','released','Intro meeting','Guide activity',false,'flexible','anytime',false,'none',ARRAY[]::uuid[],
 'Open on day one','No deadline','none','No takeover. This meeting is optional.','Meeting notes and actual time spent',
 'After the meeting, the homeowner records their actual time and notes. Scheduling stays in email.','[]'::jsonb,NULL,NULL,
 'Optional. Meet with ARHA before closing to talk through your goals, the Active Owner program and how we will work together. Your DFY representative joins this meeting.',
 'A clear start helps everyone understand what matters to you and what happens next.',
 '1. Reply to the meeting email to choose a time.
2. Before you meet, write down your goals and questions.
3. After the meeting, record the date, your notes and the actual time you spent.','intro','once'),
('A61','released','Co-Host Collaboration','Guide activity',false,'flexible','anytime',false,'none',ARRAY[]::uuid[],
 'Open on day one','No deadline','none','No takeover. This meeting is optional.','Meeting notes and actual time spent',
 'After the meeting, the homeowner records their actual time and notes. Scheduling stays in email.','[]'::jsonb,NULL,NULL,
 'Optional. Meet with ARHA before closing to talk through co-host responsibilities, decisions and how you want to work together.',
 'A shared understanding now makes day-to-day collaboration easier after your home goes live.',
 '1. Reply to the meeting email to choose a time.
2. Think about how involved you want to be and bring your questions.
3. After the meeting, record the date, your notes and the actual time you spent.','co_host_collaboration','once'),
('A62','released','Post-Handoff','Guide activity',false,'flexible','anytime',false,'none',ARRAY[]::uuid[],
 'Open on day one','No deadline','none','No takeover. This meeting is optional.','Meeting notes and actual time spent',
 'After the meeting, the homeowner records their actual time and notes. Scheduling stays in email.','[]'::jsonb,NULL,NULL,
 'Optional. Meet with ARHA after handoff to review how the home is running and talk through the first confirmed booking when it is available.',
 'This is a chance to ask questions, review the first stay and agree on any follow-up.',
 '1. Reply to the meeting email to choose a time.
2. Review your handoff notes and bring questions. When the first booking is confirmed, review its details too.
3. After the meeting, record the date, your notes and the actual time you spent.','post_handoff','once'),
('A63','released','Pricing','Guide activity',false,'flexible','anytime',false,'none',ARRAY[]::uuid[],
 'Open on day one','No deadline','none','No takeover. This meeting is optional.','Meeting notes and actual time spent',
 'After the meeting, the homeowner records their actual time and notes. Scheduling stays in email.','[]'::jsonb,NULL,NULL,
 'Optional. Meet with ARHA 1 to 2 weeks after go-live to review early pricing and booking information for your home.',
 'Early information helps you and ARHA discuss pricing with shared context.',
 '1. Reply to the meeting email to choose a time.
2. Note any questions or preferences you want to discuss. ARHA brings the pricing information.
3. After the meeting, record the date, your notes and the actual time you spent.','pricing','once'),
('A64','released','Weekly check-ins','Guide activity',false,'flexible','anytime',false,'none',ARRAY[]::uuid[],
 'Open on day one','No deadline','none','No takeover. These meetings are optional.','Notes and actual time spent for each check-in',
 'After each meeting, the homeowner records their actual time and notes on the same card. Scheduling stays in email.','[]'::jsonb,0.5,0.5,
 'Optional. Meet with ARHA for 30 minutes each week during your first 90 days. You or the team can end the series when it is complete.',
 'Regular check-ins give you a consistent place to share questions, review progress and talk through what comes next.',
 '1. Reply to the meeting email to choose a time.
2. Bring questions or topics you want to review.
3. After each check-in, open this card and add the date, your notes and the actual time you spent.
4. When this was your last check-in, select This was our last check-in before saving.','weekly','weekly_manual_close'),
('A65','released','MTR Transition','Guide activity',false,'flexible','anytime',false,'none',ARRAY[]::uuid[],
 'Open on day one','No deadline','none','No takeover. This meeting is optional.','Meeting notes and actual time spent',
 'After the meeting, the homeowner records their actual time and notes. Scheduling stays in email.','[]'::jsonb,NULL,NULL,
 'Optional. Meet with ARHA about 30 days before December 31 to talk through the move toward mid-term rentals and what it means for your home.',
 'A dedicated conversation gives you time to ask questions and understand the next steps.',
 '1. Reply to the meeting email to choose a time.
2. Bring your questions about timing, the home and the transition.
3. After the meeting, record the date, your notes and the actual time you spent.','mtr_transition','once');

-- Retire only the two predecessors; their content and history remain in the library.
DO $retire$
DECLARE c public.ao_library_cards;
BEGIN
  FOR c IN SELECT * FROM public.ao_library_cards WHERE code IN ('A31','A33') ORDER BY code LOOP
    UPDATE public.ao_library_cards SET status='retired', retired_at=now(), version=version+1, updated_by=NULL, updated_at=now()
      WHERE id=c.id RETURNING * INTO c;
    INSERT INTO public.ao_library_card_history(card_id,version,snapshot,changed_by) VALUES (c.id,c.version,to_jsonb(c),NULL);
  END LOOP;
END $retire$;

-- The old cards were never started. Hide them from the owner plan and archive their empty owner items.
UPDATE public.ao_home_plan_cards pc
  SET join_outcome='already_covered', covered_reason='replaced_by_active_owner_meeting_cards', covered_source='library', covered_item_id=NULL
  FROM public.ao_library_cards c
  WHERE c.id=pc.card_id AND c.code IN ('A31','A33') AND pc.join_outcome IN ('locked','skipped_passed');
UPDATE public.owner_reviews r
  SET archived_at=now()
  FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id
  WHERE r.id=pc.owner_review_id AND c.code IN ('A31','A33') AND r.archived_at IS NULL;

-- Existing homes: use the canonical card writer for only A60-A65. No other missing cards are filled,
-- no switch or schedule changes, and no plan-ready or reminder email is queued.
DO $homes$
DECLARE h record; c record;
BEGIN
  PERFORM set_config('app.ao_engine','on',true);
  PERFORM set_config('resolve.owner_release_batch','on',true);
  FOR h IN
    SELECT DISTINCT opp.property_id, opp.program_id
    FROM public.owner_program_properties opp
    JOIN public.owner_programs op ON op.id=opp.program_id AND op.status='active' AND op.archived_at IS NULL
    JOIN public.ao_home_plan_settings s ON s.property_id=opp.property_id AND s.automated
    WHERE opp.archived_at IS NULL AND opp.inclusion_status='included'
    ORDER BY opp.property_id, opp.program_id
  LOOP
    FOR c IN SELECT id FROM public.ao_library_cards WHERE code IN ('A60','A61','A62','A63','A64','A65') ORDER BY code LOOP
      IF NOT EXISTS (SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.property_id=h.property_id AND pc.card_id=c.id) THEN
        PERFORM private.ao_add_plan_card(h.property_id,h.program_id,c.id,'open',NULL,NULL,NULL);
      END IF;
    END LOOP;
  END LOOP;
  PERFORM set_config('resolve.owner_release_batch','off',true);
  PERFORM set_config('app.ao_engine','',true);
END $homes$;

CREATE OR REPLACE FUNCTION public.ao_card_save(_card_id uuid, _patch jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.ao_library_cards; uid uuid := auth.uid();
BEGIN
  IF NOT private.ao_is_editor(uid) THEN RAISE EXCEPTION 'Only Admin or Onboarding Director can edit the card library' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM public.ao_library_cards WHERE id = _card_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Card not found'; END IF;
  IF _patch ?| ARRAY['id','code','status','version','created_at','retired_at','updated_by','updated_at'] THEN
    RAISE EXCEPTION 'These fields cannot be edited here';
  END IF;
  c := jsonb_populate_record(c, _patch);
  UPDATE public.ao_library_cards SET
    title = c.title, what_text = c.what_text, why_text = c.why_text, how_text = c.how_text,
    required_output = c.required_output, documentation_note = c.documentation_note,
    est_hours_min = c.est_hours_min, est_hours_max = c.est_hours_max, lane = c.lane, stage_window = c.stage_window,
    team_needs_this = c.team_needs_this, lock_rule = c.lock_rule, linked_template_task_ids = c.linked_template_task_ids,
    card_group = c.card_group, event_triggered = c.event_triggered, opens_text = c.opens_text,
    deadline_text = c.deadline_text, deadline_business_days = c.deadline_business_days,
    deadline_calendar_days = c.deadline_calendar_days, cutoff_rule = c.cutoff_rule,
    cutoff_business_days = c.cutoff_business_days, takeover_text = c.takeover_text, output_fields = c.output_fields,
    meeting_type = c.meeting_type, repeat_rule = c.repeat_rule,
    version = version + 1, updated_by = uid, updated_at = now()
  WHERE id = _card_id RETURNING * INTO c;
  INSERT INTO public.ao_library_card_history(card_id, version, snapshot, changed_by) VALUES (c.id, c.version, to_jsonb(c), uid);
  RETURN c.version;
END $function$;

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
REVOKE ALL ON FUNCTION public.ao_close_meeting_series(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ao_close_meeting_series(uuid) TO authenticated, service_role;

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

DROP FUNCTION public.ao_owner_portal_plan(uuid);
CREATE FUNCTION public.ao_owner_portal_plan(_program uuid)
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
REVOKE ALL ON FUNCTION public.ao_owner_portal_plan(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ao_owner_portal_plan(uuid) TO authenticated, service_role;

INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
SELECT NULL,'System migration','active_owner_meeting_cards_applied','app_settings',NULL,'Active Owner meeting cards',
 'Six optional meeting cards replace the unfinished handoff and first-booking meeting cards.',
 jsonb_build_object('retired_codes',ARRAY['A31','A33']),
 jsonb_build_object('new_codes',ARRAY['A60','A61','A62','A63','A64','A65'],'homes',count(DISTINCT pc.property_id))
FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id
WHERE c.code IN ('A60','A61','A62','A63','A64','A65');

COMMIT;
