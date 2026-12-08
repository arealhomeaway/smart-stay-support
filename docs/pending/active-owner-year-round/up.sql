-- Active Owner year-round work and six-home prerequisites. Staged; no live application.
CREATE TABLE private.active_owner_year_round_backup(key text PRIMARY KEY,payload jsonb NOT NULL);
INSERT INTO private.active_owner_year_round_backup VALUES ('meta',jsonb_build_object('started_at',now()));
INSERT INTO private.active_owner_year_round_backup SELECT 'card:'||id::text,to_jsonb(c) FROM public.ao_library_cards c WHERE code IN ('N10','A14');
INSERT INTO private.active_owner_year_round_backup SELECT 'plan:'||id::text,to_jsonb(pc) FROM public.ao_home_plan_cards pc WHERE EXISTS(SELECT 1 FROM public.ao_library_cards c WHERE c.id=pc.card_id AND c.code IN ('N10','A14'));
INSERT INTO private.active_owner_year_round_backup SELECT 'review:'||r.id::text,to_jsonb(r) FROM public.owner_reviews r WHERE EXISTS(
  SELECT 1 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id WHERE pc.owner_review_id=r.id AND c.code IN ('N10','A14'));
ALTER TABLE public.owner_work_saves ADD COLUMN work_date date;
ALTER TABLE public.ao_contributions ADD COLUMN title_snapshot text;
UPDATE public.ao_contributions c SET title_snapshot=l.title FROM public.ao_library_cards l WHERE l.id=c.card_id AND c.title_snapshot IS NULL;

ALTER TABLE public.ao_library_cards DROP CONSTRAINT ao_library_cards_repeat_rule_check;
ALTER TABLE public.ao_library_cards ADD CONSTRAINT ao_library_cards_repeat_rule_check CHECK (
  repeat_rule IN ('once','weekly_manual_close','monthly_manual_close','stay_manual_close')
  AND (repeat_rule<>'weekly_manual_close' OR meeting_type='weekly')
  AND (repeat_rule NOT IN ('monthly_manual_close','stay_manual_close') OR meeting_type IS NULL)
);

CREATE TABLE public.ao_appliance_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_card_id uuid NOT NULL UNIQUE REFERENCES public.ao_home_plan_cards(id),
  property_id uuid NOT NULL REFERENCES public.properties(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed')),
  notes text,
  files jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_by uuid,
  completed_at timestamptz
);
GRANT SELECT ON public.ao_appliance_verifications TO authenticated;
GRANT ALL ON public.ao_appliance_verifications TO service_role;
ALTER TABLE public.ao_appliance_verifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY ao_appliance_verifications_staff_read ON public.ao_appliance_verifications
  FOR SELECT TO authenticated USING (private.is_staff(auth.uid()));

-- Three real template steps. They stay open until the Project Manager does the work.
INSERT INTO public.onboarding_tasks(
  id,property_id,stage,title,detail,description,done_when,video_url,assigned_to,assigned_seat,
  status,blocks_handoff,is_required,requires_owner_approval,evidence_required,sort_order,
  schedule_anchor,schedule_offset_days,schedule_offset_unit,due_on_source,tags,template_task_id,
  is_demo,owner_dependency,created_by
)
SELECT x.id,p.id,tt.stage,tt.title,tt.detail,tt.description,tt.done_when,tt.video_url,op.project_manager,
  coalesce(tt.functional_role,tt.role),'open',false,tt.is_required,false,false,tt.sort_order,
  tt.schedule_anchor,tt.offset_days,coalesce(tt.offset_unit,'calendar'),'template_v2',tt.tags,tt.id,
  false,null,NULL
FROM (VALUES
  ('a1000000-0000-4000-8000-000000000001'::uuid,'61d75516-d1ea-43b4-a8f9-f2476393c516'::uuid),
  ('a1000000-0000-4000-8000-000000000002'::uuid,'2ac3120b-cec9-4735-b4b6-c130bdab63fd'::uuid),
  ('a1000000-0000-4000-8000-000000000003'::uuid,'cef6cc5e-9c71-4110-9261-6165c75d1adc'::uuid)
) x(id,property_id)
JOIN public.properties p ON p.id=x.property_id AND p.is_demo=false AND p.archived_at IS NULL
JOIN public.onboarding_projects op ON op.property_id=p.id AND op.status='active'
JOIN public.onboarding_template_tasks tt ON tt.id='cc81839b-69c4-4953-a46b-10bad4b44147';

UPDATE public.ao_home_plan_cards pc SET linked_task_id=x.task_id
FROM (VALUES
  ('98ddfca4-3aca-4468-bd6f-9c745f620f64'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid),
  ('5d1edf36-cb82-43ac-9077-b28f4ba4e9e9'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid),
  ('a966bcbf-7d32-48c8-9b0c-128fed5d5885'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid),
  ('e9e3690d-5034-4ba7-85f8-86c21e74e1cd'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid),
  ('ac1a74d2-654d-4f95-af3b-7262a572e711'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid),
  ('c421e297-69a6-478b-bbfa-ea1705447a3d'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid)
) x(plan_card_id,task_id)
WHERE pc.id=x.plan_card_id AND pc.join_outcome='locked' AND pc.unlocked_at IS NULL AND pc.linked_task_id IS NULL;

-- Reuse the two existing families; snapshots keep historical titles unchanged.
UPDATE public.ao_library_cards SET
  title='Review monthly guest feedback and choose useful improvements',
  what_text='Choose a month with real guest feedback. Read the reviews and comments, identify patterns and suggest one useful improvement, or record why no change is needed.',
  why_text='Regular review helps you and ARHA respond to what guests actually experience without repeating an unchanged exercise.',
  how_text=E'1. Choose the month you are reviewing.\n2. Read the guest feedback available for your home.\n3. Note a pattern, a specific improvement, or why nothing needs changing.\n4. Save the month, your notes and the actual time you spent. Each month stays in My History.',
  required_output='Monthly feedback review with a pattern, improvement or reason no change is needed',
  documentation_note='Keep the review month, your notes and actual time with each entry. Use a new entry for a new month; edit an existing entry to correct it.',
  opens_text='Guest feedback is available for your home',lock_rule='none',linked_template_task_ids='{}',
  repeat_rule='monthly_manual_close',version=version+1,updated_at=now()
WHERE code='N10';
INSERT INTO public.ao_library_card_history(card_id,version,snapshot,changed_by)
SELECT id,version,to_jsonb(c),NULL FROM public.ao_library_cards c WHERE code='N10';

UPDATE public.ao_library_cards SET
  title='Review your home after a stay',
  what_text='Choose a real stay and review its cleaning and maintenance record. If a walkthrough was arranged, document what you personally checked. Flag a specific condition or improvement, or record that nothing needs changing.',
  why_text='A stay-by-stay record helps you see how the home is holding up and gives ARHA useful follow-up without confusing cleaner completion with staff review.',
  how_text=E'1. Choose the stay you are reviewing.\n2. Review the confirmed cleaning record, shared photos and linked maintenance. A missing record is not a clean bill of health.\n3. Add your observations or a genuine walkthrough record.\n4. Save the stay, your notes and actual time. Each stay stays in My History.',
  required_output='Stay-specific review with observations and any follow-up for ARHA',
  documentation_note='Keep the stay, notes, shared files and actual time with each entry. Cleaner completion and ARHA review remain separate facts.',
  opens_text='A real stay at your home has ended',lock_rule='none',linked_template_task_ids='{}',
  repeat_rule='stay_manual_close',version=version+1,updated_at=now()
WHERE code='A14';
INSERT INTO public.ao_library_card_history(card_id,version,snapshot,changed_by)
SELECT id,version,to_jsonb(c),NULL FROM public.ao_library_cards c WHERE code='A14';

INSERT INTO public.ao_library_cards(
  id,version,title,what_text,why_text,how_text,required_output,documentation_note,
  est_hours_min,est_hours_max,lane,stage_window,team_needs_this,lock_rule,linked_template_task_ids,
  code,status,card_group,event_triggered,opens_text,deadline_text,deadline_business_days,
  deadline_calendar_days,cutoff_rule,cutoff_business_days,takeover_text,output_fields,
  once_per_owner,owner_needed,meeting_type,repeat_rule
) VALUES (
  'a6600000-0000-4000-8000-000000000066',1,'Review monthly pricing and positioning',
  'Choose a month and compare your home''s current positioning with relevant comparable homes. Explain a pricing recommendation or question for ARHA. Use real available information and your own research.',
  'A monthly review keeps pricing discussions current and separate from the one-time Pricing meeting and four-week comparable-listings exercise.',
  E'1. Choose the review month.\n2. Review available pricing information and relevant comparable homes.\n3. Write a specific recommendation, question, or why the current approach still makes sense.\n4. Save the month, your notes and actual time. Each month stays in My History.',
  'Monthly pricing recommendation or questions with supporting context',
  'Keep the review month, comparison notes, links and actual time with each entry. No rates or occupancy are invented.',
  NULL,NULL,'flexible','anytime',false,'none','{}','A66','released','Guide activity',false,'Open on day one',
  '',NULL,NULL,'none',1,'','[
    {"key":"recommendation","label":"Recommendation or current approach","type":"long_text"},
    {"key":"reason","label":"Comparison and reasoning","type":"long_text"},
    {"key":"question","label":"Question for ARHA","type":"long_text"}
  ]',false,false,NULL,'monthly_manual_close'
);

-- One review_source rule for every direct card save, unified save and correction.
CREATE OR REPLACE FUNCTION private.ao_validate_repeat_source(_plan_card uuid,_old_save uuid,_values jsonb)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='public' AS $function$
DECLARE pc public.ao_home_plan_cards; code text; rule text; review_source text; source_month date;
BEGIN
  SELECT c.code,c.repeat_rule INTO code,rule FROM public.ao_home_plan_cards pc0 JOIN public.ao_library_cards c ON c.id=pc0.card_id WHERE pc0.id=_plan_card;
  IF rule IS NULL OR rule='once' THEN RETURN; END IF;
  IF code IN ('N10','A66') THEN
    review_source:=nullif(_values->>'sourceMonth','');
    IF review_source IS NULL OR review_source !~ '^\d{4}-\d{2}$' THEN RAISE EXCEPTION 'Choose the review month.'; END IF;
    source_month:=(review_source||'-01')::date;
    IF source_month>date_trunc('month',private.business_today())::date THEN RAISE EXCEPTION 'Choose a month that has started.'; END IF;
    IF code='N10' AND NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards p JOIN public.guest_feedback g ON g.property_id=p.property_id
      WHERE p.id=_plan_card AND g.submitted_at IS NOT NULL AND date_trunc('month',coalesce(g.stay_end,(g.submitted_at AT TIME ZONE 'America/Chicago')::date))=source_month) THEN
      RAISE EXCEPTION 'That month has no guest feedback for this home.';
    END IF;
    IF EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.card_id=_plan_card AND s.field_values->>'sourceMonth'=review_source
      AND s.id IS DISTINCT FROM _old_save AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves x WHERE x.supersedes=s.id)) THEN
      RAISE EXCEPTION 'That month is already saved. Edit its entry instead.';
    END IF;
  ELSIF code='A14' THEN
    review_source:=nullif(_values->>'sourceStay','');
    IF review_source IS NULL OR NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards p JOIN public.arrival_reservations r ON r.property_id=p.property_id
      WHERE p.id=_plan_card AND r.ownerrez_booking_id=review_source AND coalesce(r.is_block,false)=false AND coalesce(r.is_test,false)=false
        AND lower(coalesce(r.status,'active')) NOT IN ('cancelled','canceled') AND coalesce(r.booking_type,'')<>'block'
        AND r.departure_on<=private.business_today()) THEN
      RAISE EXCEPTION 'Choose a real stay that has ended at this home.';
    END IF;
    IF EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.card_id=_plan_card AND s.field_values->>'sourceStay'=review_source
      AND s.id IS DISTINCT FROM _old_save AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves x WHERE x.supersedes=s.id)) THEN
      RAISE EXCEPTION 'That stay is already saved. Edit its entry instead.';
    END IF;
  END IF;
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
  INSERT INTO public.ao_contributions(plan_card_id, property_id, program_id, card_id, submitted_by, field_values, title_snapshot)
    SELECT pc.id, pc.property_id, pc.program_id, pc.card_id, uid, coalesce(_values, '{}'::jsonb), c.title FROM public.ao_library_cards c WHERE c.id=pc.card_id RETURNING id INTO cid;
  -- The unified save has already reserved this exact receipt in this transaction.
  -- Exclude only that receipt; another month/stay entry still fails validation.
  PERFORM private.ao_validate_repeat_source(pc.id,(
    SELECT s.id FROM public.owner_work_saves s
    WHERE s.card_id=pc.id AND s.program_id=pc.program_id AND s.actor_id=uid
      AND s.saved_at=transaction_timestamp() AND s.field_values=coalesce(_values,'{}'::jsonb)
    ORDER BY s.saved_at DESC,s.id LIMIT 1
  ),_values);
  IF EXISTS (SELECT 1 FROM public.ao_library_cards c WHERE c.id = pc.card_id AND c.repeat_rule IN ('weekly_manual_close','monthly_manual_close','stay_manual_close')) THEN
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
  IF pc.owner_completed_at IS NULL AND c.repeat_rule NOT IN ('weekly_manual_close','monthly_manual_close','stay_manual_close') THEN RAISE EXCEPTION 'Send your answer first.'; END IF;
  PERFORM private.ao_validate_repeat_source(pc.id,(SELECT s.id FROM public.owner_work_saves s WHERE s.card_id=pc.id ORDER BY s.saved_at DESC LIMIT 1),_values);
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
DECLARE uid uuid:=auth.uid(); pc public.ao_home_plan_cards; editor boolean; prev_flag text; card_title text; card_rule text;
BEGIN
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=_plan_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This series is not available.'; END IF;
  SELECT c.title,c.repeat_rule INTO card_title,card_rule FROM public.ao_library_cards c WHERE c.id=pc.card_id;
  IF card_rule NOT IN ('weekly_manual_close','monthly_manual_close','stay_manual_close') THEN RAISE EXCEPTION 'This is not an open repeat series.'; END IF;
  editor:=private.ao_is_editor(uid);
  IF NOT (editor OR private.owner_current_property_for_actor(uid,pc.property_id,pc.program_id)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE='42501';
  END IF;
  IF pc.owner_completed_at IS NOT NULL THEN RETURN false; END IF;
  IF NOT editor AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.card_id=pc.id AND s.program_id=pc.program_id AND s.actor_id=uid) THEN
    RAISE EXCEPTION 'Log an entry before closing the series.';
  END IF;
  UPDATE public.ao_home_plan_cards SET owner_completed_at=now() WHERE id=pc.id;
  prev_flag:=current_setting('resolve.ao_engine_item_update',true);
  PERFORM set_config('resolve.ao_engine_item_update','on',true);
  UPDATE public.owner_reviews SET status='answered',responded_at=coalesce(responded_at,now()),updated_at=now() WHERE id=pc.owner_review_id;
  PERFORM set_config('resolve.ao_engine_item_update',coalesce(prev_flag,''),true);
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,reason,before_value,after_value)
  VALUES(uid,CASE WHEN editor THEN 'Active Owner editor' ELSE 'Homeowner' END,CASE WHEN card_rule='weekly_manual_close' THEN 'ao_weekly_series_closed' ELSE 'ao_repeat_series_closed' END,'ao_home_plan_card',pc.id,card_title,
    CASE WHEN editor THEN 'Staff closed the series' WHEN card_rule='weekly_manual_close' THEN 'Homeowner marked the last check-in' ELSE 'Homeowner marked the last entry' END,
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
  IF mins IS NULL OR mins<0 OR mins>1440 OR (mins=0 AND coalesce(_change->>'allowZero','')<>'true') THEN RAISE EXCEPTION 'Enter the time you spent, up to 24 hours.'; END IF;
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
 phase text; title text:='Added work'; issue boolean:=false; tmp uuid; old_entry uuid; entry_day date;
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
 entry_day:=nullif(_save->>'entryDate','')::date;
 IF entry_day IS NULL OR NOT isfinite(entry_day) OR entry_day>private.business_today() THEN RAISE EXCEPTION 'Choose a work date no later than today.'; END IF;
 IF src='plan' AND card IS NOT NULL THEN PERFORM private.ao_validate_repeat_source(card,old.id,vals); END IF;
 issue:=card IS NOT NULL AND (rid IS NULL AND src IN ('plan','review'));
 IF rid IS NOT NULL THEN SELECT * INTO r FROM public.owner_reviews WHERE id=rid; END IF;
 phase:=CASE WHEN r.phase IN ('onboarding','ongoing') THEN r.phase ELSE coalesce(_save->>'phase','ongoing') END;
 -- A receipt is the replay key and card link, never a second hour total.
 INSERT INTO public.owner_work_saves(id,program_id,actor_id,source,card_id,title,field_values,files,property_ids,supersedes,flagged,work_date)
 VALUES(sid,pid,uid,src,card,coalesce(title,'Added work'),vals,files,homes,old.id,issue,entry_day);
 IF mins>0 OR old_entry IS NOT NULL THEN
  IF old_entry IS NOT NULL THEN
   IF EXISTS(SELECT 1 FROM public.owner_time_entries e WHERE e.id=old_entry AND e.owner_user_id=uid AND e.activity=act AND e.minutes=mins AND e.entry_date=(_save->>'entryDate')::date) AND jsonb_array_length(paths)=0 THEN eid:=old_entry;
   ELSE eid:=public.owner_update_time_entry(old_entry,jsonb_build_object('mode','edit','activity',act,'entryDate',_save->>'entryDate','minutes',mins,'addPaths',paths,'allowZero',mins=0)); END IF;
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
  IF src<>'plan' OR card IS NULL THEN RAISE EXCEPTION 'Only a repeat series can be closed here.'; END IF;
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
 'date',coalesce(s.work_date::text,''),'savedAt',s.saved_at,'activity',concat_ws(E'\n',s.field_values->>'activity',nullif(s.field_values->>'link','')),'minutes',0,
 'superseded',EXISTS(SELECT 1 FROM public.owner_work_saves x WHERE x.supersedes=s.id),'actorId',s.actor_id,'values',s.field_values,'files',s.files,'paths','[]'::jsonb,'propertyIds',to_jsonb(s.property_ids),'flagged',s.flagged)
 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.entry_id IS NULL
 UNION ALL
 SELECT jsonb_build_object('id',c.id,'entryId',NULL,'saveId',NULL,'source','plan','cardId',c.plan_card_id,'title',coalesce(c.title_snapshot,l.title),'kind','Card',
 'date','','savedAt',c.submitted_at,'activity',coalesce(c.field_values->>'activity',c.field_values::text),'minutes',0,
 'superseded',false,'reviewId',(SELECT pc.owner_review_id FROM public.ao_home_plan_cards pc WHERE pc.id=c.plan_card_id),'actorId',c.submitted_by,'values',c.field_values,'files',c.files,'paths','[]'::jsonb,'propertyIds',jsonb_build_array(c.property_id),'flagged',false)
 FROM public.ao_contributions c JOIN public.ao_library_cards l ON l.id=c.card_id
 WHERE c.program_id=_program AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.source='plan' AND s.card_id=c.plan_card_id)
 UNION ALL
 SELECT jsonb_build_object('id',r.id,'entryId',NULL,'saveId',NULL,'source','review','cardId',r.id,'title',r.title,'kind','Card','date','',
 'savedAt',r.responded_at,'activity',r.owner_response,'minutes',0,'superseded',false,'actorId',NULL,'values','{}'::jsonb,'files','[]'::jsonb,'paths','[]'::jsonb,
 'propertyIds',CASE WHEN r.property_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(r.property_id) END,'flagged',false)
 FROM public.owner_reviews r WHERE r.program_id=_program AND r.responded_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.owner_review_id=r.id)
 AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.card_id=r.id)
 UNION ALL
 SELECT jsonb_build_object('id',w.id,'entryId',NULL,'saveId',NULL,'source','opportunity','cardId',w.id,'title',w.title,'kind','Card',
 'date','','savedAt',coalesce(w.completed_at,w.responded_at),'activity',coalesce(w.owner_response->-1->>'text',''),
 'minutes',0,'superseded',false,'actorId',NULL,'values','{}'::jsonb,'files','[]'::jsonb,'paths','[]'::jsonb,'propertyIds',jsonb_build_array(w.property_id),'flagged',false)
 FROM public.work_items w WHERE w.program_id=_program AND w.kind='opportunity' AND (w.completed_at IS NOT NULL OR w.responded_at IS NOT NULL)
 AND NOT EXISTS(SELECT 1 FROM public.owner_work_saves s WHERE s.program_id=_program AND s.card_id=w.id)
 ) SELECT coalesce(jsonb_agg(row ORDER BY row->>'savedAt' DESC,row->>'id'),'[]'::jsonb) INTO result FROM rows;
 RETURN result;
END $function$;


DROP FUNCTION public.ao_owner_portal_plan(uuid);
CREATE FUNCTION public.ao_owner_portal_plan(_program uuid)
RETURNS TABLE(plan_card_id uuid,property_id uuid,code text,title text,what_text text,opens_text text,lane text,stage_window text,output_fields jsonb,join_outcome text,unlocked_at timestamptz,deadline_at timestamptz,expired_at timestamptz,owner_completed_at timestamptz,owner_review_id uuid,once_per_owner boolean,meeting_type text,repeat_rule text,why_text text,how_text text,required_output text,documentation_note text,source_options jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $function$
 SELECT pc.id,pc.property_id,c.code,c.title,c.what_text,c.opens_text,c.lane,c.stage_window,c.output_fields,pc.join_outcome,
   pc.unlocked_at,pc.deadline_at,pc.expired_at,pc.owner_completed_at,pc.owner_review_id,c.once_per_owner,c.meeting_type,c.repeat_rule,
   c.why_text,c.how_text,c.required_output,c.documentation_note,
   CASE c.code WHEN 'N10' THEN coalesce((SELECT jsonb_agg(jsonb_build_object('key',months.key,'label',months.label,'date',months.day) ORDER BY months.day DESC) FROM (
     SELECT DISTINCT to_char(date_trunc('month',coalesce(g.stay_end,(g.submitted_at AT TIME ZONE 'America/Chicago')::date)),'YYYY-MM') AS key,
       to_char(date_trunc('month',coalesce(g.stay_end,(g.submitted_at AT TIME ZONE 'America/Chicago')::date)),'Mon YYYY') AS label,
       date_trunc('month',coalesce(g.stay_end,(g.submitted_at AT TIME ZONE 'America/Chicago')::date))::date AS day
     FROM public.guest_feedback g WHERE g.property_id=pc.property_id AND g.is_demo=prog.is_demo AND g.submitted_at IS NOT NULL
   ) months),'[]'::jsonb)
   WHEN 'A14' THEN coalesce((SELECT jsonb_agg(jsonb_build_object('key',r.ownerrez_booking_id,'label',to_char(r.arrival_on,'Mon DD')||' to '||to_char(r.departure_on,'Mon DD, YYYY'),'date',r.departure_on) ORDER BY r.departure_on DESC)
     FROM public.arrival_reservations r WHERE r.property_id=pc.property_id AND coalesce(r.is_block,false)=false AND coalesce(r.is_test,false)=false
       AND lower(coalesce(r.status,'active')) NOT IN ('cancelled','canceled') AND coalesce(r.booking_type,'')<>'block' AND r.departure_on<=private.business_today()
   ),'[]'::jsonb) ELSE '[]'::jsonb END
 FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id
 JOIN public.ao_home_plan_settings s ON s.property_id=pc.property_id AND s.automated
 JOIN public.owner_programs prog ON prog.id=pc.program_id
 WHERE pc.program_id=_program AND pc.join_outcome IN ('locked','open') AND auth.uid() IS NOT NULL
   AND (private.owner_current_property_for_actor(auth.uid(),pc.property_id,_program) OR public.is_internal_staff(auth.uid()))
 ORDER BY c.code
$function$;
REVOKE ALL ON FUNCTION public.ao_owner_portal_plan(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ao_owner_portal_plan(uuid) TO authenticated,service_role;

-- Owner-safe mirrored maintenance and explicitly shared Ticket documents.
CREATE FUNCTION public.owner_home_work_orders(_program_id uuid,_property_ids uuid[],_preview boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $function$
WITH visible AS (
  SELECT property_id FROM private.owner_current_properties(_program_id,_property_ids,_preview)
), orders AS (
  SELECT w.id,w.property_id,w.linked_ticket_id,
    CASE WHEN w.status IN ('Created','In Progress','Finished','Approved','Closed','Deleted') THEN w.status ELSE 'Unknown' END AS status,
    w.scheduled_date,w.created_at,w.finished_at
  FROM visible v JOIN public.owner_programs p ON p.id=_program_id
  JOIN public.breezeway_work_orders w ON w.property_id=v.property_id AND w.department='maintenance'
  WHERE w.status<>'Deleted'
), docs AS (
  SELECT d.id AS document_id,left(coalesce(d.original_filename,d.title,'File'),300) AS name,d.property_id,t.id AS ticket_id
  FROM visible v JOIN public.owner_programs p ON p.id=_program_id
  JOIN public.tickets t ON t.property_id=v.property_id AND t.is_demo=p.is_demo
  JOIN public.documents d ON d.entity_type='ticket' AND d.entity_id=t.id AND d.property_id=t.property_id
    AND d.owner_recipient_program_id=p.id AND d.owner_recipient_id=p.owner_record_id AND d.is_demo=p.is_demo
  WHERE d.visibility='owner_shared' AND d.upload_status='stored' AND d.deleted_at IS NULL AND d.archived_at IS NULL
    AND (_preview OR public.owner_document_access(d.id,auth.uid()))
)
SELECT jsonb_build_object(
  'orders',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.scheduled_date DESC NULLS LAST,o.created_at DESC,o.id) FROM orders o),'[]'::jsonb),
  'ticketDocuments',coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.document_id) FROM docs d),'[]'::jsonb)
) $function$;
REVOKE ALL ON FUNCTION public.owner_home_work_orders(uuid,uuid[],boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.owner_home_work_orders(uuid,uuid[],boolean) TO authenticated,service_role;

-- Reservation-first stays. Only the saved Matched record links a clean; no nearest-date guessing.
CREATE FUNCTION public.owner_stay_records(_program_id uuid,_property_ids uuid[],_preview boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $function$
WITH visible AS (
  SELECT property_id FROM private.owner_current_properties(_program_id,_property_ids,_preview)
), stays AS (
  SELECT r.property_id,r.ownerrez_booking_id,r.arrival_on,r.departure_on
  FROM visible v JOIN public.owner_programs p ON p.id=_program_id
  JOIN public.arrival_reservations r ON r.property_id=v.property_id
  WHERE coalesce(r.is_block,false)=false AND coalesce(r.is_test,false)=false
    AND lower(coalesce(r.status,'active')) NOT IN ('cancelled','canceled')
    AND coalesce(r.booking_type,'')<>'block'
    AND EXISTS(SELECT 1 FROM public.properties h WHERE h.id=r.property_id AND h.is_demo=p.is_demo)
)
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'property_id',s.property_id,'ownerrez_booking_id',s.ownerrez_booking_id,'arrival_on',s.arrival_on,'departure_on',s.departure_on,
  'match_state',m.state,'match_confidence',m.confidence,'clean_status',w.status,'clean_finished_at',coalesce(w.finished_at,dr.clean_completed_at),
  'reviewed_at',coalesce(cr.reviewed_at,dr.clean_reviewed_at),'review_outcome',cr.outcome,
  'shared_documents',coalesce(files.rows,'[]'::jsonb),'maintenance_ticket_refs',coalesce(refs.refs,'[]'::jsonb),
  'review_plan_card_id',review_card.id,'review_output_fields',review_card.output_fields
) ORDER BY s.departure_on DESC,s.ownerrez_booking_id),'[]'::jsonb)
FROM stays s
LEFT JOIN public.departure_clean_matches m ON m.property_id=s.property_id AND m.ownerrez_booking_id=s.ownerrez_booking_id AND m.state='matched'
LEFT JOIN public.breezeway_work_orders w ON w.id=m.breezeway_work_order_id AND w.property_id=s.property_id AND w.department='housekeeping'
LEFT JOIN LATERAL (
  SELECT r.reviewed_at,r.outcome,r.linked_ticket_ids,r.photo_document_ids FROM public.cleaning_reviews r
  WHERE r.property_id=s.property_id AND r.ownerrez_booking_id=s.ownerrez_booking_id ORDER BY r.reviewed_at DESC LIMIT 1
) cr ON true
LEFT JOIN LATERAL (
  SELECT r.clean_completed_at,r.clean_reviewed_at,r.attachment_document_ids FROM public.departure_reviews r
  WHERE r.property_id=s.property_id AND r.ownerrez_booking_id=s.ownerrez_booking_id ORDER BY r.created_at DESC LIMIT 1
) dr ON true
LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object('document_id',d.id,'name',left(coalesce(d.original_filename,d.title,'File'),300)) ORDER BY d.id) AS rows
  FROM public.documents d JOIN public.owner_programs p ON p.id=_program_id
  WHERE d.property_id=s.property_id AND d.owner_recipient_program_id=p.id AND d.owner_recipient_id=p.owner_record_id
    AND d.visibility='owner_shared' AND d.upload_status='stored' AND d.deleted_at IS NULL AND d.archived_at IS NULL AND d.is_demo=p.is_demo
    AND (d.id=ANY(coalesce(cr.photo_document_ids,'{}'::uuid[])) OR d.id=ANY(coalesce(dr.attachment_document_ids,'{}'::uuid[])))
    AND (_preview OR public.owner_document_access(d.id,auth.uid()))
) files ON true
LEFT JOIN LATERAL (
  SELECT jsonb_agg(t.ref ORDER BY t.ref) AS refs FROM public.tickets t
  WHERE t.property_id=s.property_id AND t.category='maintenance' AND t.id=ANY(coalesce(cr.linked_ticket_ids,'{}'::uuid[]))
) refs ON true
LEFT JOIN LATERAL (
  SELECT pc.id,c.output_fields FROM public.ao_home_plan_cards pc JOIN public.ao_library_cards c ON c.id=pc.card_id
  WHERE pc.program_id=_program_id AND pc.property_id=s.property_id AND c.code='A14' AND pc.join_outcome IN ('locked','open') LIMIT 1
) review_card ON true
$function$;
REVOKE ALL ON FUNCTION public.owner_stay_records(uuid,uuid[],boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.owner_stay_records(uuid,uuid[],boolean) TO authenticated,service_role;

-- Existing-appliance alternative: a genuine staff verification, never a pretend delivery.
CREATE FUNCTION public.ao_start_appliance_verification(_plan_card uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $function$
DECLARE uid uuid:=auth.uid(); pc public.ao_home_plan_cards; vid uuid;
BEGIN
  IF uid IS NULL OR NOT private.ao_is_editor(uid) THEN RAISE EXCEPTION 'Only an Active Owner editor can add this verification.' USING ERRCODE='42501'; END IF;
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=_plan_card FOR UPDATE;
  IF NOT FOUND OR pc.join_outcome<>'locked' OR pc.unlocked_at IS NOT NULL OR pc.linked_task_id IS NOT NULL
    OR NOT EXISTS(SELECT 1 FROM public.ao_library_cards c WHERE c.id=pc.card_id AND c.code='N02') THEN
    RAISE EXCEPTION 'This card needs its linked staff step or an existing verification.';
  END IF;
  INSERT INTO public.ao_appliance_verifications(plan_card_id,property_id,created_by)
  VALUES(pc.id,pc.property_id,uid) RETURNING id INTO vid;
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,after_value)
  VALUES(uid,'Active Owner editor','ao_appliance_verification_started','ao_appliance_verification',vid,'Existing appliances',jsonb_build_object('planCardId',pc.id,'propertyId',pc.property_id));
  RETURN vid;
END $function$;
REVOKE ALL ON FUNCTION public.ao_start_appliance_verification(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ao_start_appliance_verification(uuid) TO authenticated,service_role;

CREATE FUNCTION public.ao_complete_appliance_verification(_verification uuid,_notes text,_files jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $function$
DECLARE uid uuid:=auth.uid(); v public.ao_appliance_verifications; pc public.ao_home_plan_cards; f jsonb; clean_files jsonb;
BEGIN
  IF uid IS NULL OR NOT private.ao_is_editor(uid) THEN RAISE EXCEPTION 'Only an Active Owner editor can verify existing appliances.' USING ERRCODE='42501'; END IF;
  IF length(btrim(coalesce(_notes,'')))<3 THEN RAISE EXCEPTION 'Record what you verified.'; END IF;
  IF length(_notes)>2000 THEN RAISE EXCEPTION 'Keep the verification note under 2,000 characters.'; END IF;
  IF jsonb_typeof(_files) IS DISTINCT FROM 'array' OR jsonb_array_length(_files)<1 OR jsonb_array_length(_files)>20 THEN
    RAISE EXCEPTION 'Add at least one owner-shared appliance record or label photo.';
  END IF;
  SELECT * INTO v FROM public.ao_appliance_verifications WHERE id=_verification FOR UPDATE;
  IF NOT FOUND OR v.status<>'pending' THEN RAISE EXCEPTION 'This verification was already completed. Refresh to see it.'; END IF;
  SELECT * INTO pc FROM public.ao_home_plan_cards WHERE id=v.plan_card_id;
  IF NOT FOUND OR pc.property_id IS DISTINCT FROM v.property_id OR pc.owner_completed_at IS NOT NULL THEN RAISE EXCEPTION 'The homeowner card changed. Stop and inspect it.'; END IF;
  FOR f IN SELECT * FROM jsonb_array_elements(_files) LOOP
    IF NOT EXISTS(SELECT 1 FROM public.documents d JOIN public.owner_programs p ON p.id=pc.program_id
      WHERE d.id=(f->>'document_id')::uuid AND d.property_id=v.property_id AND d.entity_type='property' AND d.entity_id=v.property_id
        AND d.upload_status='stored' AND d.visibility='owner_shared' AND d.deleted_at IS NULL AND d.archived_at IS NULL
        AND d.owner_recipient_program_id=p.id AND d.owner_recipient_id=p.owner_record_id AND d.is_demo=p.is_demo) THEN
      RAISE EXCEPTION 'Every file must be stored and shared with this home''s homeowner.';
    END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(jsonb_build_object('document_id',x->>'document_id','name',left(coalesce(x->>'name',''),300))),'[]'::jsonb)
  INTO clean_files FROM jsonb_array_elements(_files) x;
  UPDATE public.ao_appliance_verifications SET status='completed',notes=btrim(_notes),files=clean_files,completed_by=uid,completed_at=now() WHERE id=v.id;
  PERFORM private.ao_unlock(pc.id,uid);
  INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,before_value,after_value)
  VALUES(uid,'Active Owner editor','ao_existing_appliances_verified','ao_appliance_verification',v.id,'Existing appliances',
    jsonb_build_object('status','pending'),jsonb_build_object('status','completed','planCardId',pc.id,'fileCount',jsonb_array_length(clean_files)));
  RETURN v.id;
END $function$;
REVOKE ALL ON FUNCTION public.ao_complete_appliance_verification(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ao_complete_appliance_verification(uuid,text,jsonb) TO authenticated,service_role;

INSERT INTO public.ao_appliance_verifications(id,plan_card_id,property_id,created_by) VALUES
  ('b1000000-0000-4000-8000-000000000001','ab29149c-092b-4f19-b199-8569c0fbaeb8','bacd3693-5a52-4ec0-a560-1281aadac37e',NULL),
  ('b1000000-0000-4000-8000-000000000002','68b098cb-0788-4502-9c60-b4aeec533343','79319968-80c9-4f00-b6c9-608c0b1881dc',NULL),
  ('b1000000-0000-4000-8000-000000000003','4cf20c5f-4058-4ec0-bb03-191d340a4c5f','9de75678-9e34-4219-a186-ed0da15f0092',NULL);

-- Existing enabled homes receive the new pricing card once; no demo rows are created.
DO $add$
DECLARE p record; pricing_card_id constant uuid:='a6600000-0000-4000-8000-000000000066';
  previous_release_flag text:=current_setting('resolve.owner_release_batch',true);
BEGIN
  PERFORM set_config('resolve.owner_release_batch','on',true);
  FOR p IN
    SELECT s.property_id,op.id AS program_id
    FROM public.ao_home_plan_settings s
    JOIN public.owner_program_properties e ON e.property_id=s.property_id
      AND e.inclusion_status='included' AND e.archived_at IS NULL AND e.is_demo=false
    JOIN public.owner_programs op ON op.id=e.program_id
    JOIN public.properties h ON h.id=s.property_id AND h.owner_record_id=op.owner_record_id
    WHERE s.automated AND op.is_demo=false AND h.is_demo=false
      AND op.archived_at IS NULL AND h.archived_at IS NULL
    ORDER BY s.property_id
  LOOP
    IF NOT EXISTS(SELECT 1 FROM public.ao_home_plan_cards pc WHERE pc.program_id=p.program_id AND pc.property_id=p.property_id AND pc.card_id=pricing_card_id) THEN
      PERFORM private.ao_add_plan_card(p.property_id,p.program_id,pricing_card_id,'open',NULL,'{}'::jsonb,NULL);
    END IF;
  END LOOP;
  PERFORM set_config('resolve.owner_release_batch',coalesce(previous_release_flag,''),true);
END $add$;

-- Reused repeat cards become available from day one. Their sources remain real home records.
DO $unlock$
DECLARE pc public.ao_home_plan_cards;
  previous_release_flag text:=current_setting('resolve.owner_release_batch',true);
BEGIN
  PERFORM set_config('resolve.owner_release_batch','on',true);
  FOR pc IN SELECT p.* FROM public.ao_home_plan_cards p JOIN public.ao_library_cards c ON c.id=p.card_id
    WHERE c.code IN ('N10','A14') AND p.join_outcome='locked' AND p.unlocked_at IS NULL AND p.owner_completed_at IS NULL ORDER BY p.id
  LOOP PERFORM private.ao_unlock(pc.id,NULL); END LOOP;
  PERFORM set_config('resolve.owner_release_batch',coalesce(previous_release_flag,''),true);
END $unlock$;

INSERT INTO public.audit_log(actor_id,actor_label,action,entity_type,entity_id,entity_label,after_value)
VALUES(NULL,'Admin-approved database change','active_owner_year_round_applied','active_owner_year_round','a6600000-0000-4000-8000-000000000066','Active Owner year-round',
  jsonb_build_object('essentialsHomes',3,'applianceVerificationHomes',3,'repeatCards',3,'yearByWorkDate',true,'ownerWorkAndStayReaders',true));
